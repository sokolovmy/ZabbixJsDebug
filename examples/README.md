# Zabbix JS Debug samples

These samples show the two script kinds the extension supports: a preprocessing step and a Script item. Open the **`examples` folder itself** as the VS Code workspace root and press F5, or use the Command Palette, to run them with breakpoints, variables and logging.

| File | What it shows |
| --- | --- |
| `temperature.js` + `temperature.value` | A preprocessing step with the `{$SCALE}` macro; input `"253"` divided by 10. |
| `api.js` + `api.value` | A Script item that reads `params` and calls a URL through `HttpRequest`. |
| `.zabbix/macros.json` | The macro values used by both samples. |
| `.vscode/launch.json` | A ready-made `zabbix-js` launch configuration for F5. |
| `demo-http/` | Static files served by the local test web server for `api.js`. |

## Prerequisites

- VS Code 1.100 or later with this extension installed, and a trusted workspace.
- Node.js 18 or later on `PATH` (the script runs in Node).
- curl available for the HTTP sample, and npm/npx for `http-server`.

## Open the right folder

The macro file is resolved from the **opened workspace root**, so `{$SCALE}` and `{$API.URL}` only resolve when `.zabbix/macros.json` is found there. (The `.value` files are read next to their script, so they are not affected.) Pick one of these:

- **Open the `examples` folder itself** (recommended — works everywhere):
  - From a repository clone: **File → Open Folder…** and select `examples`, or run `code examples` in a terminal at the repository root.
  - From an installed extension: run **Extensions: Open Extensions Folder** from the Command Palette and open the `holse.zabbix-js-debug-<version>/examples` directory.
- **Open the repository root** (clone only, not the installed extension): the repository ships a `.vscode/settings.json` that points `zabbixJsDebug.macrosFile` at `examples/.zabbix/macros.json`, so the samples resolve their macros from the repository root too.

## Run a script

Open `temperature.js` or `api.js`, then either:

- open the Command Palette and run **Zabbix JS Debug: Debug Active Script**, or
- press F5 and pick the bundled **Zabbix JS Debug** configuration.

Use **Run and Debug → Variables** to inspect variables, the **Debug Console** for `Zabbix.log` output and the returned value, and set breakpoints on any line. The **Macro** view lists the configured entries read-only; edit `.zabbix/macros.json` and start a new run to apply a change.

## Run `temperature.js`

This script substitutes `{$SCALE}` from `.zabbix/macros.json` (`10`) before it runs:

```js
const scale = {$SCALE};
const temperature = Number(value) / scale;
Zabbix.log(4, 'Scaled temperature: ' + temperature);
return temperature;
```

With `temperature.value` supplying `{ "value": "253" }`, the Debug Console logs `Scaled temperature: 25.3` and the returned value is `25.3`. The `.value` file uses the `value` field for preprocessing; a `params` field is used for Script items instead.

## Run `api.js` with the test web server

`api.js` is a Script item: its `.value` file supplies a `params` object, and macros inside parameter values are substituted (unlike a preprocessing `value`, which is substituted as source):

```js
var params = JSON.parse(value);
var request = new HttpRequest();
var body = request.get(params.url);
Zabbix.log(4, 'HTTP status: ' + request.getStatus());
return body;
```

With `api.value` = `{ "params": { "url": "{$API.URL}" } }` and `{$API.URL}` = `http://127.0.0.1:8080/status`, the script fetches that URL and returns its body.

### Start the test web server

Serve the static `demo-http` directory. From the repository root:

```sh
npx --yes http-server examples/demo-http -p 8080 -a 127.0.0.1
```

From inside the `examples` folder (for example the installed extension directory):

```sh
npx --yes http-server demo-http -p 8080 -a 127.0.0.1
```

Verify it responds, then stop it with Ctrl+C:

```sh
curl http://127.0.0.1:8080/status
```

The command prints `{"status":"ok"}`.

### Run the script

With the server running, run `api.js` the same way as before. The returned value is `{"status":"ok"}` and the Debug Console logs `HTTP status: 200`.

If port 8080 is taken, change `-p` and update `{$API.URL}` in `.zabbix/macros.json` to the same port.

Any static server that serves the `demo-http` directory on `127.0.0.1:8080` works in place of `http-server`.

## Troubleshooting

- **`Missing macro value: {$…}`** — the workspace root does not resolve `.zabbix/macros.json`. Open the `examples` folder itself, or the repository root (which ships a setting that points at the examples macros).
- **HTTP request fails** — the test web server is not running, or curl is missing. Start the server and check `curl --version`.
- **Unexpected result in `api.js`** — the port in `{$API.URL}` does not match the server's `-p` value.
