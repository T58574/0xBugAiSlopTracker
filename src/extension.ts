import * as vscode from 'vscode';
import { SlopScanner } from './scanner';
import { AiSlopSidebarProvider } from './sidebarProvider';

export function activate(context: vscode.ExtensionContext) {
  // Create Diagnostic Collection for inline problem squigglies
  const diagnosticCollection = vscode.languages.createDiagnosticCollection('0xAiSlop');
  context.subscriptions.push(diagnosticCollection);

  // Instantiate Scanner & Sidebar Provider
  const scanner = new SlopScanner(diagnosticCollection);
  const sidebarProvider = new AiSlopSidebarProvider(context.extensionUri, scanner);

  // Register Webview View Provider
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      AiSlopSidebarProvider.viewType,
      sidebarProvider
    )
  );

  // Create Status Bar Item
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = '0xAiSlop.scan';
  statusBarItem.text = '$(shield) AI Slop: Scan';
  statusBarItem.tooltip = 'Кликните для сканирования выбранного проекта на AI Slop';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  // Commands
  const scanCmd = vscode.commands.registerCommand('0xAiSlop.scan', async () => {
    statusBarItem.text = '$(sync~spin) AI Slop: Сканирование...';
    await sidebarProvider.executeScan();
    statusBarItem.text = '$(shield) AI Slop: Scan';
  });

  const fixCmd = vscode.commands.registerCommand('0xAiSlop.fix', async () => {
    await sidebarProvider.executeFix();
  });

  const selectFolderCmd = vscode.commands.registerCommand('0xAiSlop.selectFolder', async () => {
    await sidebarProvider.promptUserForFolder();
  });

  const openPanelCmd = vscode.commands.registerCommand('0xAiSlop.openPanel', () => {
    vscode.commands.executeCommand('workbench.view.extension.0x-ai-slop-container');
  });

  context.subscriptions.push(scanCmd, fixCmd, selectFolderCmd, openPanelCmd);

  // Auto-scan on save if enabled in config
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      const config = vscode.workspace.getConfiguration('0xAiSlop');
      if (config.get<boolean>('autoScanOnSave')) {
        vscode.commands.executeCommand('0xAiSlop.scan');
      }
    })
  );

  console.log('0x AI Slop Inspector активирован!');
}

export function deactivate() {}
