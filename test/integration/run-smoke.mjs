/**
 * Local smoke test driver. Runs the extension in a real VS Code window twice:
 * once from source (F5 equivalent) and once from the packaged VSIX. Requires a
 * GUI VS Code >= 1.100 because the Node debug path uses the built-in js-debug
 * extension, which is unavailable in a headless host.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const { runTests, resolveCliPathFromVSCodeExecutablePath } = require('@vscode/test-electron');

// VS Code must start as the real app, not as a plain Node process. Editors and
// agent hosts sometimes export this, which breaks launching the desktop binary.
delete process.env.ELECTRON_RUN_AS_NODE;

const root = fileURLToPath(new URL('../..', import.meta.url));
const examples = path.join(root, 'examples');
const testsPath = fileURLToPath(new URL('./smoke.test.mjs', import.meta.url));
const vsix = path.join(root, 'extension.vsix');

// Derive the extension id from the manifest so the installer check and the inner
// test never hardcode a value that must track package.json.
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const extensionId = `${manifest.publisher}.${manifest.name}`;

const vscodeExecutablePath =
  process.env.VSCODE_EXECUTABLE_PATH || '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
const nodePath = process.env.SMOKE_NODE_PATH || process.execPath;

/** Flags shared by the source and VSIX runs. The profile is isolated so the
 * machine's own extensions and settings never leak in. */
function baseArgs(profile) {
  return [
    examples,
    '--disable-workspace-trust',
    `--user-data-dir=${profile.user}`,
    `--extensions-dir=${profile.ext}`,
  ];
}

function makeProfile(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `zabbix-js-smoke-${label}-`));
  const profile = { dir, user: path.join(dir, 'user'), ext: path.join(dir, 'ext') };
  fs.mkdirSync(profile.user);
  fs.mkdirSync(profile.ext);
  return profile;
}

function requireVsix() {
  if (!fs.existsSync(vsix)) {
    throw new Error(`Missing ${vsix}; run \`npm run build\` before the smoke test.`);
  }
}

/** Mode 1: load the extension from source, like pressing F5. */
async function runSourceMode() {
  console.log(`\n[smoke] mode=dev  extension=${root}`);
  const profile = makeProfile('dev');
  try {
    await runTests({
      vscodeExecutablePath,
      extensionDevelopmentPath: root,
      extensionTestsPath: testsPath,
      launchArgs: baseArgs(profile),
      extensionTestsEnv: {
        SMOKE_MODE: 'dev',
        SMOKE_NODE_PATH: nodePath,
        SMOKE_EXTENSION_ID: extensionId,
      },
    });
  } finally {
    fs.rmSync(profile.dir, { recursive: true, force: true });
  }
}

/**
 * Mode 2: install the packaged VSIX into an isolated profile and run that
 * on-disk copy. The install proves the artifact installs, and loading the
 * installed directory exercises exactly the packaged `dist/` (ESM entry plus
 * `xml_worker.py`). Reusing `runTests` keeps the launch lifecycle identical to
 * mode 1 and avoids a launch that could hang without a test runner.
 */
async function runVsixMode() {
  console.log(`\n[smoke] mode=vsix extension=${vsix}`);
  requireVsix();
  const profile = makeProfile('vsix');
  try {
    const cli = resolveCliPathFromVSCodeExecutablePath(vscodeExecutablePath);
    const install = spawnSync(
      cli,
      [
        `--user-data-dir=${profile.user}`,
        `--extensions-dir=${profile.ext}`,
        '--install-extension',
        vsix,
        '--force',
      ],
      { stdio: 'inherit' },
    );
    if (install.status !== 0) throw new Error(`VSIX install failed with code ${install.status}`);

    const installed = fs
      .readdirSync(profile.ext)
      .find((name) => name.startsWith(`${extensionId}-`));
    if (!installed) throw new Error(`extension ${extensionId} was not installed`);
    const installedPath = path.join(profile.ext, installed);

    await runTests({
      vscodeExecutablePath,
      extensionDevelopmentPath: installedPath,
      extensionTestsPath: testsPath,
      launchArgs: baseArgs(profile),
      extensionTestsEnv: {
        SMOKE_MODE: 'vsix',
        SMOKE_NODE_PATH: nodePath,
        SMOKE_EXTENSION_ID: extensionId,
      },
    });
  } finally {
    fs.rmSync(profile.dir, { recursive: true, force: true });
  }
}

async function main() {
  if (!fs.existsSync(vscodeExecutablePath)) {
    throw new Error(`VS Code executable not found: ${vscodeExecutablePath}`);
  }
  await runSourceMode();
  await runVsixMode();
  console.log('\n[smoke] all modes passed');
}

main().catch((error) => {
  console.error(`\n[smoke] failed: ${error.message}`);
  process.exit(1);
});
