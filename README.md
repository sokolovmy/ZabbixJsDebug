# Maintaining Zabbix JS Debug

This is the repository README for maintainers. The user-facing overview and installation guide for the VS Code Marketplace listing is in [MARKETPLACE.md](MARKETPLACE.md).

## Set up a working copy

Use Node.js 22.18 or later and npm; the tests run TypeScript files directly through Node type stripping. When bootstrapping a new repository from the patch, set `repository.url` to your GitHub URL and `publisher` to your Marketplace publisher ID in `package.json`. Then run `npm install` and commit the resulting `package-lock.json`. After that, use `npm ci` on a fresh clone. The extension name and publisher together identify the Marketplace listing; the old local prototype is a separate extension.

```sh
npm ci
npm run compile
npm test
npm run format:check
npm run build
```

The build writes `extension.vsix`. Use **Extensions: Install from VSIX** to test it. To debug the extension itself, run `npm run compile` first, then open the repository root in VS Code and press F5. In the Extension Development Host, open `temperature.js` and run **Zabbix JS Debug: Debug Active Script**. The launch configuration opens `examples` as the workspace, so the sample macros file resolves correctly. The repository `.vscode/settings.json` points `zabbixJsDebug.macrosFile` at `examples/.zabbix/macros.json`, so the samples also run from the repository root. For the HTTP example, run `npx --yes http-server examples/demo-http -p 8080 -a 127.0.0.1` from the repository root first. See [examples/README.md](examples/README.md) for a step-by-step walkthrough of both samples.

`npm run test:smoke` builds the VSIX and runs an automated version of both manual checks in a real VS Code window: first the extension from source (F5 equivalent), then the packaged VSIX installed into an isolated profile. It needs a GUI VS Code >= 1.100 on `macOS`, `Linux`, or `Windows`; set `VSCODE_EXECUTABLE_PATH` if it is not at the default location. The smoke test drives the Node debug path, so it relies on the built-in js-debug extension and opens short-lived windows. CI does not run it.

`npm install` still prints one deprecation warning for `@secretlint/secretlint-rule-preset-recommend`. It comes from `@vscode/vsce@4.1.1` and will go away once vsce moves to Secretlint v14; no local action is needed.

## Where to make changes

| Module                 | Responsibility                                                                    |
| ---------------------- | --------------------------------------------------------------------------------- |
| `extension.ts`         | Register the command, select the workspace and delegate the launch.               |
| `core.ts`              | Resolve paths and prepare the script body and input without depending on VS Code. |
| `runner.ts`            | Run the script body under its original filename inside Node.                      |
| `api.ts`               | Expose the selected HTTP and logging API names.                                   |
| `http.ts`, `crypto.ts` | Synchronous HTTP and binary/cryptographic helpers.                                |
| `xml.ts`               | XPath and XML conversion through the bundled libxml2 (WASM).                      |
| `macro-panel.ts`       | Present workspace macro entries without exposing environment secrets.             |
| `native-runner.ts`     | Stream an external process and remove temporary expanded source.                  |

Use Prettier conventions (two-space indentation, single quotes and semicolons) for TypeScript. TypeScript sources live in `src/` and compile to `dist/`. Run `npm run format` after editing source code. Put runtime tests in `test/`; verify VS Code UI changes manually in the Extension Development Host. Keep end-user instructions in `MARKETPLACE.md` and release procedures here. All user settings use the case-sensitive `zabbixJsDebug.*` prefix.

## XML behavior

`XML.query`, `XML.toJson` and `XML.fromJson` run synchronously in-process through `libxml2-wasm` (the same libxml2 engine as the Zabbix server). `test/xml.test.ts` pins the contract with golden cases, so keep them green when touching `xml.ts`.

Differences from the former Python/`lxml` worker are intentional and small: parsing uses libxml2's own limits (nesting depth 256, 10 MB text nodes), the 10 second subprocess timeout is gone, and libxml2 diagnostic text may differ slightly. Decoding turns namespaced elements and attributes into Clark notation (`{uri}name`); `fromJson` does not yet emit namespaces, so round-tripping deeply namespaced documents is not supported.

## Publish a release

Pull requests and pushes to `main` run tests and package the VSIX. Download the build artifact and smoke-test it before tagging. Configure a GitHub environment named `marketplace` with a secret `VSCE_PAT` (Azure DevOps PAT with Marketplace → Manage and publisher access). Protect release tags and configure environment approval as appropriate. Do not commit tokens.

Set an unpublished version in `package.json`, update the lock file, and commit both. Tag that exact commit `v<version>` and push the tag. The workflow rejects a version mismatch. Only a matching release tag triggers publication of the already built VSIX. See [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) for publisher setup.
