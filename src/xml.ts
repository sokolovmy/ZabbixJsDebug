import { ParseOption, XmlCData, XmlDocument, XmlElement, XmlText } from 'libxml2-wasm';
import type { XmlNode, XmlSimpleNode, XmlTreeNode } from 'libxml2-wasm';

/** Match the old worker's parser: no network, no external entities, plain text for CDATA. */
const PARSE_OPTIONS =
  ParseOption.XML_PARSE_NONET | ParseOption.XML_PARSE_NO_XXE | ParseOption.XML_PARSE_NOCDATA;

function clark(node: { name: string; namespaceUri: string }): string {
  return node.namespaceUri ? `{${node.namespaceUri}}${node.name}` : node.name;
}

function isSimpleNode(node: XmlNode): node is XmlSimpleNode {
  return node instanceof XmlText || node instanceof XmlCData;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Python `format(value, ".15g")`: 15 significant digits, exponent when it is < -4 or >= 15. */
function formatG15(value: number): string {
  if (Number.isNaN(value)) return 'nan';
  if (value === Infinity) return 'inf';
  if (value === -Infinity) return '-inf';
  if (value === 0) return Object.is(value, -0) ? '-0' : '0';
  const negative = value < 0;
  const [mantissa, exponentPart] = Math.abs(value).toExponential(14).split('e');
  const exponent = Number(exponentPart);
  const digits = mantissa.replace('.', '');
  let text: string;
  if (exponent < -4 || exponent >= 15) {
    const fraction = digits.slice(1).replace(/0+$/, '');
    text =
      digits[0] +
      (fraction ? `.${fraction}` : '') +
      `e${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`;
  } else if (exponent >= 0) {
    text =
      digits.length <= exponent + 1
        ? digits + '0'.repeat(exponent + 1 - digits.length)
        : `${digits.slice(0, exponent + 1)}.${digits.slice(exponent + 1)}`;
    if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  } else {
    text = `0.${'0'.repeat(-exponent - 1)}${digits}`.replace(/0+$/, '').replace(/\.$/, '');
  }
  return negative ? `-${text}` : text;
}

/** Python `repr` of a float, used by `str()` and `json.dumps` for non-string scalars. */
function pythonFloat(value: number): string {
  if (Number.isNaN(value)) return 'nan';
  if (value === Infinity) return 'inf';
  if (value === -Infinity) return '-inf';
  if (value === 0) return Object.is(value, -0) ? '-0.0' : '0.0';
  const negative = value < 0;
  const [mantissa, exponentPart] = Math.abs(value).toExponential().split('e');
  const exponent = Number(exponentPart);
  const digits = mantissa.replace('.', '');
  let text: string;
  if (exponent < -4 || exponent >= 16) {
    const fraction = digits.slice(1).replace(/0+$/, '');
    text =
      digits[0] +
      (fraction ? `.${fraction}` : '') +
      `e${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`;
  } else if (exponent >= 0) {
    text =
      digits.length <= exponent + 1
        ? `${digits}${'0'.repeat(exponent + 1 - digits.length)}.0`
        : `${digits.slice(0, exponent + 1)}.${digits.slice(exponent + 1)}`;
  } else {
    text = `0.${'0'.repeat(-exponent - 1)}${digits}`;
  }
  return negative ? `-${text}` : text;
}

/** Python `str()`: booleans and None keep their Python spelling, numbers use `repr`. */
function pythonStr(value: unknown): string {
  if (value === null || value === undefined) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (typeof value === 'number')
    return Number.isInteger(value) ? String(value) : pythonFloat(value);
  if (typeof value === 'string') return value;
  return pythonRepr(value);
}

function pythonRepr(value: unknown): string {
  if (isRecord(value)) {
    return `{${Object.entries(value)
      .map(([key, item]) => `${pythonStringRepr(key)}: ${pythonRepr(item)}`)
      .join(', ')}}`;
  }
  if (Array.isArray(value)) return `[${value.map(pythonRepr).join(', ')}]`;
  if (typeof value === 'string') return pythonStringRepr(value);
  return pythonStr(value);
}

function pythonStringRepr(text: string): string {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'";
  let result = quote;
  for (const character of text) {
    if (character === '\\') result += '\\\\';
    else if (character === quote) result += `\\${character}`;
    else if (character === '\n') result += '\\n';
    else if (character === '\r') result += '\\r';
    else if (character === '\t') result += '\\t';
    else result += character;
  }
  return result + quote;
}

/** JSON text in Python `json.dumps` style: `, ` and `: ` separators, optional ASCII escaping. */
function jsonDump(value: unknown, ensureAscii: boolean): string {
  if (value === null || value === undefined) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (typeof value === 'number')
    return Number.isInteger(value) ? String(value) : pythonFloat(value);
  if (typeof value === 'string') return jsonString(value, ensureAscii);
  if (Array.isArray(value)) {
    return `[${value.map((item) => jsonDump(item, ensureAscii)).join(', ')}]`;
  }
  return `{${Object.entries(value as Record<string, unknown>)
    .map(([key, item]) => `${jsonString(key, ensureAscii)}: ${jsonDump(item, ensureAscii)}`)
    .join(', ')}}`;
}

function jsonString(text: string, ensureAscii: boolean): string {
  const encoded = JSON.stringify(text);
  if (!ensureAscii) return encoded;
  return encoded.replace(
    /[\u007f-\uffff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/** Turn `<r>a<!--c-->b</r>` into one text node so decode/text() see a single leading string. */
function cleanElement(element: XmlElement): void {
  let child = element.firstChild;
  let previous: XmlTreeNode | null = null;
  while (child) {
    const next = child.next;
    if (child instanceof XmlElement) {
      cleanElement(child);
      previous = child;
    } else if (isSimpleNode(child)) {
      if (previous && isSimpleNode(previous)) {
        previous.content = previous.content + child.content;
        child.remove();
      } else {
        previous = child;
      }
    } else {
      child.remove();
    }
    child = next;
  }
}

/** Drop comments and processing instructions, including the document siblings of the root. */
function stripNonContent(document: XmlDocument): void {
  const root = document.root;
  cleanElement(root);
  let node = root.prev;
  while (node) {
    const previous = node.prev;
    node.remove();
    node = previous;
  }
  node = root.next;
  while (node) {
    const next = node.next;
    node.remove();
    node = next;
  }
}

function openDocument(data: unknown): XmlDocument {
  if (typeof data !== 'string') throw new Error('XML conversion failed.');
  const document = XmlDocument.fromString(data, { option: PARSE_OPTIONS });
  try {
    if (document.dtd !== null) throw new Error('DTD declarations are not supported.');
    stripNonContent(document);
  } catch (error) {
    document.dispose();
    throw error;
  }
  return document;
}

function decode(element: XmlElement): unknown {
  const fields: Record<string, unknown> = {};
  for (const attribute of element.attrs) {
    fields[`@${clark(attribute)}`] = attribute.value;
  }
  let text = '';
  let child = element.firstChild;
  if (child && isSimpleNode(child)) text = child.content;
  while (child) {
    if (child instanceof XmlElement) {
      const key = clark(child);
      const value = decode(child);
      if (!(key in fields)) fields[key] = value;
      else if (Array.isArray(fields[key])) (fields[key] as unknown[]).push(value);
      else fields[key] = [fields[key], value];
    }
    child = child.next;
  }
  const trimmed = text.trim();
  if (Object.keys(fields).length === 0) return trimmed === '' ? null : trimmed;
  if (trimmed !== '') fields['#text'] = trimmed;
  return fields;
}

function applyValue(element: XmlElement, value: unknown): void {
  if (value === null || value === undefined) return;
  if (!isRecord(value)) {
    element.addText(typeof value === 'string' ? value : jsonDump(value, true));
    return;
  }
  const entries = Object.entries(value);
  let text: string | undefined;
  for (const [key, item] of entries) {
    if (key.startsWith('@')) element.setAttr(key.slice(1), pythonStr(item));
    else if (key === '#text') text = pythonStr(item);
  }
  if (text !== undefined) element.addText(text);
  for (const [key, item] of entries) {
    if (key.startsWith('@') || key === '#text') continue;
    for (const child of Array.isArray(item) ? item : [item])
      applyValue(element.addElement(key), child);
  }
}

/**
 * libxml2-backed XML conversion stays synchronous, matching the preprocessing contract.
 * The shapes come from the former Python worker so existing scripts see no difference.
 */
export const XML = {
  query: (data: unknown, expression: string): unknown => {
    const document = openDocument(data);
    try {
      const result = document.root.eval(expression);
      if (Array.isArray(result)) {
        if (result.length === 0) return null;
        return result
          .map((node) =>
            node instanceof XmlElement ? node.toString({ format: false }) : node.content,
          )
          .join('');
      }
      if (typeof result === 'boolean') return result ? 'true' : 'false';
      if (typeof result === 'number') return formatG15(result);
      return result;
    } finally {
      document.dispose();
    }
  },
  toJson: (data: unknown): string => {
    const document = openDocument(data);
    try {
      const root = document.root;
      return jsonDump({ [clark(root)]: decode(root) }, false);
    } finally {
      document.dispose();
    }
  },
  fromJson: (data: unknown): string => {
    const parsed: unknown = typeof data === 'string' ? JSON.parse(data) : data;
    if (!isRecord(parsed) || Object.keys(parsed).length !== 1) {
      throw new Error('XML requires exactly one root element.');
    }
    const [name, value] = Object.entries(parsed)[0];
    const document = XmlDocument.create();
    try {
      applyValue(document.createRoot(name), value);
      return document.root.toString({ format: false });
    } finally {
      document.dispose();
    }
  },
};
