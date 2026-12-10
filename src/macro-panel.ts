import * as vscode from 'vscode';
import { read, type MacroEntry } from './core.ts';

/** Present configuration only. Never resolve a secret for display in the debugger. */
export function registerMacroPanel(context: vscode.ExtensionContext): (file: string) => void {
  const changes = new vscode.EventEmitter<void>();
  let entries: [string, MacroEntry][] = [];

  const provider: vscode.TreeDataProvider<[string, MacroEntry]> = {
    onDidChangeTreeData: changes.event,
    getChildren: () => entries,
    getTreeItem([name, value]) {
      const item = new vscode.TreeItem(name);
      item.description =
        typeof value === 'string' ? JSON.stringify(value) : `env: ${value?.env ?? '?'}`;
      return item;
    },
  };

  context.subscriptions.push(
    changes,
    vscode.window.registerTreeDataProvider('zabbixJs.macros', provider),
  );

  return (file: string) => {
    entries = Object.entries(read<Record<string, MacroEntry>>(file, {}));
    changes.fire();
  };
}
