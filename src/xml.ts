import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const worker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'xml_worker.py');

/** libxml2-backed XPath stays synchronous, matching the contract of preprocessing scripts. */
function convert(operation: string, data: unknown, expression?: string): unknown {
  const python = process.env.ZABBIX_JS_PYTHON || 'python3';
  const result = spawnSync(python, [worker], {
    input: JSON.stringify({ operation, data, expression }),
    encoding: 'utf8',
    timeout: 10000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'XML conversion failed.');
  return JSON.parse(result.stdout);
}

export const XML = {
  query: (data: unknown, expression: string) => convert('query', data, expression),
  toJson: (data: unknown) => convert('toJson', data),
  fromJson: (data: unknown) => convert('fromJson', data),
};
