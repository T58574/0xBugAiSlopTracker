import * as vscode from 'vscode';
import { SlopScanner } from './scanner';
import { AiSlopSidebarProvider } from './sidebarProvider';

export function activate(context: vscode.ExtensionContext) {
  const diagnosticCollection = vscode.languages.createDiagnosticCollection('0xAiSlop');
  context.subscriptions.push(diagnosticCollection);

  const scanner = new SlopScanner(diagnosticCollection);
  const sidebarProvider = new AiSlopSidebarProvider(context.extensionUri, scanner);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      AiSlopSidebarProvider.viewType,
      sidebarProvider
    )
  );

  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = '0xAiSlop.scan';
  statusBarItem.text = '$(shield) AI Slop: Scan';
  statusBarItem.tooltip = 'Кликните для сканирования выбранного проекта на AI Slop';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  const scanCmd = vscode.commands.registerCommand('0xAiSlop.scan', async () => {
    statusBarItem.text = '$(sync~spin) AI Slop: Сканирование...';
    await sidebarProvider.executeScan();
    statusBarItem.text = '$(shield) AI Slop: Scan';
  });

  const selectFolderCmd = vscode.commands.registerCommand('0xAiSlop.selectFolder', async () => {
    await sidebarProvider.promptUserForFolder();
  });

  const openPanelCmd = vscode.commands.registerCommand('0xAiSlop.openPanel', () => {
    vscode.commands.executeCommand('workbench.view.extension.0x-ai-slop-container');
  });

  context.subscriptions.push(scanCmd, selectFolderCmd, openPanelCmd);

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(() => {
      const config = vscode.workspace.getConfiguration('0xAiSlop');
      if (config.get<boolean>('autoScanOnSave')) {
        vscode.commands.executeCommand('0xAiSlop.scan');
      }
    })
  );
}

export function deactivate(): void {
  // Cleanup resources when extension is deactivated
}
