/** Compile the user file as a function body so line numbers match the editor. */
import * as fs from 'node:fs';
import * as vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { load, type LaunchSpec } from './core.ts';
import { api } from './api.ts';

function run(spec: LaunchSpec): void {
  const { body, value } = load(spec);
  const log = (level: number, message: string) => console.error(`[${level}] ${message}`);
  const script = vm.compileFunction(body, ['value'], {
    filename: spec.file,
    parsingContext: vm.createContext(api(spec.naming, log)),
  });
  console.log(script(value));
}

// Resolve both sides so a symlinked program path still starts the runner.
const entry = process.argv[1];
if (entry && fs.realpathSync(entry) === fileURLToPath(import.meta.url)) {
  run(JSON.parse(process.argv[2]));
}

export { run };
