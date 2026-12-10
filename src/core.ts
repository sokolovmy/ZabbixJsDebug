/** File and input preparation shared by the Node and native runners. */
import * as fs from 'node:fs';
import * as path from 'node:path';

export const macro = /\{\$[A-Z0-9_.]+\}/g;

export type MacroEntry = string | { env?: string };

/** A launch specification passed from the extension to the Node runner. */
export interface LaunchSpec {
  file: string;
  input: string;
  macros: string;
  naming: 'legacy' | 'modern';
  runtime: 'node' | 'duktape';
  bin: string;
}

/** The compiled script body and the serialized value supplied to it. */
export interface PrepareResult {
  body: string;
  value: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A missing optional file uses its default; an unreadable or malformed file does not. */
export function read<T>(file: string, fallback: T): T {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '')) as T;
  } catch {
    throw new Error(`Invalid JSON: ${file}`);
  }
}

/** Resolve supported path placeholders against the active document. */
export function location(template: string, file: string, root: string): string {
  const variables: Record<string, string> = {
    fileDirname: path.dirname(file),
    fileBasenameNoExtension: path.parse(file).name,
    workspaceFolder: root,
  };
  const expanded = template.replace(/\$\{([^}]+)\}/g, (_, key: string) => {
    if (!Object.hasOwn(variables, key)) throw new Error(`Unknown path variable: ${key}`);
    return variables[key];
  });
  return path.resolve(root, expanded);
}

/** Preprocessing substitutes source text; Script items substitute data before serialization. */
export function prepare(
  source: string,
  input: unknown,
  macros: unknown,
  env: NodeJS.ProcessEnv = process.env,
): PrepareResult {
  if (!isObject(macros)) throw new Error('Expected a JSON object in the macros file.');
  const macroTable = macros;

  function expand(text: string): string {
    return text.replace(macro, (key) => {
      const entry = macroTable[key];
      if (typeof entry === 'string') return entry;
      if (isObject(entry) && typeof entry.env === 'string' && Object.hasOwn(env, entry.env)) {
        return env[entry.env] as string;
      }
      throw new Error(`Missing macro value: ${key}`);
    });
  }

  if (!isObject(input) || Object.keys(input).length !== 1) {
    throw new Error('The .value file must contain exactly one field: value or params.');
  }
  if (typeof input.value === 'string') {
    return { body: expand(source), value: input.value };
  }
  if (!isObject(input.params)) throw new Error('Expected a string value or a params object.');

  const params: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(input.params)) {
    if (typeof value !== 'string') throw new Error(`params.${key} must be a string.`);
    params[key] = expand(value);
  }
  return { body: source, value: JSON.stringify(params) };
}

export function load(spec: LaunchSpec): PrepareResult {
  const source = fs.readFileSync(spec.file, 'utf8');
  return prepare(source, read(spec.input, { value: '' }), read(spec.macros, {}));
}
