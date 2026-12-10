import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepare } from '../src/core.ts';

const directory = path.dirname(fileURLToPath(import.meta.url));

test('preprocessing: literal, whitespace, no input expansion', () => {
  const result = prepare('return {$X};', { value: ' {$X}\n' }, { '{$X}': '12' });
  assert.deepEqual(result, { body: 'return 12;', value: ' {$X}\n' });
});

test('params: structured expansion and escaping', () => {
  const result = prepare(
    'return value;',
    { params: { x: '{$X}' } },
    { '{$X}': { env: 'X' } },
    { X: '"\n$&' },
  );
  assert.deepEqual(JSON.parse(result.value), { x: '"\n$&' });
});

test('missing macro', () => {
  assert.throws(() => prepare('{$X}', { value: '' }, {}), /Missing macro value/);
});

test('invalid inputs', () => {
  for (const input of [{}, { value: '', params: {} }, { value: 1 }, { params: { x: 5 } }]) {
    assert.throws(() => prepare('', input, {}));
  }
});

test('runner: example', () => {
  const root = path.resolve(directory, '../examples');
  const result = spawnSync(
    process.execPath,
    [
      path.join(directory, '../dist/runner.js'),
      JSON.stringify({
        file: path.join(root, 'temperature.js'),
        input: path.join(root, 'temperature.value'),
        macros: path.join(root, '.zabbix/macros.json'),
        naming: 'modern',
        runtime: 'node',
      }),
    ],
    { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '25.3');
});

test('runner: XML resolves the worker next to the compiled runner', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'zabbix-js-test-'));
  try {
    const file = path.join(workspace, 'script.js');
    fs.writeFileSync(file, "return XML.query('<r><a>x</a></r>', '/r/a/text()');");
    const result = spawnSync(
      process.execPath,
      [
        path.join(directory, '../dist/runner.js'),
        JSON.stringify({
          file,
          input: path.join(workspace, 'missing.value'),
          macros: path.join(workspace, 'missing.json'),
          naming: 'modern',
          runtime: 'node',
        }),
      ],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'x');
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});
