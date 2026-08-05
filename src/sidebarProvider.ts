import * as vscode from 'vscode';
import { SlopScanner, SlopScanResult, SlopIssue } from './scanner';
import { getWebviewContent } from './webviewHtml';

export class AiSlopSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = '0x-ai-slop-sidebar';
  private _view?: vscode.WebviewView;
  private _scanner: SlopScanner;
  private _lastResult?: SlopScanResult;
  private _currentTargetDir: string = '';

  constructor(
    private readonly _extensionUri: vscode.Uri,
    scanner: SlopScanner
  ) {
    this._scanner = scanner;
    if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
      this._currentTargetDir = vscode.workspace.workspaceFolders[0].uri.fsPath;
    }
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ) {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri]
    };

    webviewView.webview.html = getWebviewContent();

    this.sendWorkspaceFoldersToWebview();

    webviewView.webview.onDidReceiveMessage(async (data) => {
      switch (data.type) {
        case 'selectFolder': {
          await this.promptUserForFolder();
          break;
        }
        case 'changeTargetDir': {
          if (data.dir) {
            this._currentTargetDir = data.dir;
            this.sendStateToWebview({ targetDir: this._currentTargetDir });
          }
          break;
        }
        case 'triggerScan': {
          if (data.targetDir) {
            this._currentTargetDir = data.targetDir;
          }
          await this.executeScan();
          break;
        }
        case 'openFile': {
          if (data.file && typeof data.line === 'number') {
            this.openFileAtLine(data.file, data.line);
          }
          break;
        }
        case 'copyAiPrompt': {
          if (data.issue) {
            this.copyAiPromptForIssue(data.issue);
          }
          break;
        }
        case 'copyAllAiPrompt': {
          this.copyAllAiPrompt();
          break;
        }
      }
    });

    if (this._lastResult) {
      this.sendResultToWebview(this._lastResult);
    }
  }

  public async promptUserForFolder() {
    const options: vscode.OpenDialogOptions = {
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: 'Выбрать папку для сканирования',
      title: 'Выберите папку проекта'
    };

    const folderUri = await vscode.window.showOpenDialog(options);
    if (folderUri && folderUri.length > 0) {
      this._currentTargetDir = folderUri[0].fsPath;
      this.sendWorkspaceFoldersToWebview();
      vscode.window.showInformationMessage(`Целевая папка выбрана: ${this._currentTargetDir}`);
    }
  }

  public async executeScan() {
    if (!this._currentTargetDir) {
      if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
        this._currentTargetDir = vscode.workspace.workspaceFolders[0].uri.fsPath;
      } else {
        await this.promptUserForFolder();
      }
    }

    if (!this._currentTargetDir) {
      vscode.window.showWarningMessage('0x AI Slop: Пожалуйста, выберите папку для сканирования.');
      return;
    }

    this.sendStateToWebview({ status: 'scanning', targetDir: this._currentTargetDir });

    vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `0x AI Slop: Проверка проекта...`,
        cancellable: false
      },
      async (progress) => {
        try {
          const result = await this._scanner.runScan(this._currentTargetDir, (msg) => progress.report({ message: msg }));
          this._lastResult = result;
          this.sendResultToWebview(result);

          if (result.totalIssues === 0) {
            vscode.window.showInformationMessage(`0x AI Slop: Чистый код! Качество ${result.score}/100.`);
          } else {
            vscode.window.showWarningMessage(`0x AI Slop: Найдено ${result.totalIssues} проблем(ы). Оценка: ${result.score}/100.`);
          }
        } catch (err: unknown) {
          const errorMessage = err instanceof Error ? err.message : String(err);
          vscode.window.showErrorMessage(`Ошибка сканирования: ${errorMessage}`);
          this.sendStateToWebview({ status: 'idle', targetDir: this._currentTargetDir });
        }
      }
    );
  }

  private openFileAtLine(filePath: string, lineNumber: number) {
    const uri = vscode.Uri.file(filePath);
    vscode.workspace.openTextDocument(uri).then(doc => {
      vscode.window.showTextDocument(doc).then(editor => {
        const line = Math.max(0, lineNumber - 1);
        const range = doc.lineAt(line).range;
        editor.selection = new vscode.Selection(range.start, range.end);
        editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
      });
    }, () => {
      vscode.window.showErrorMessage(`Не удалось открыть файл: ${filePath}`);
    });
  }

  private copyAiPromptForIssue(issue: SlopIssue) {
    const relFile = issue.relFile || issue.file;
    const prompt = `Пожалуйста, исправи проблему AI Slop в проекте:\n\n` +
      `- Файл: \`${relFile}\` (строка ${issue.line}:${issue.column})\n` +
      `- Правило: \`${issue.rule}\` (${issue.category})\n` +
      `- Описание: ${issue.message}\n` +
      (issue.help ? `- Рекомендация: ${issue.help}\n` : '') +
      (issue.detail ? `- Детали: ${issue.detail}\n` : '') +
      `\nОчисти код в указанном месте от AI Slop и убедись, что функционал сохраняется.`;

    vscode.env.clipboard.writeText(prompt).then(() => {
      vscode.window.showInformationMessage(`📋 Промпт для файла ${relFile}:${issue.line} скопирован в буфер обмена!`);
    });
  }

  private copyAllAiPrompt() {
    if (!this._lastResult || !this._lastResult.issues || this._lastResult.issues.length === 0) {
      vscode.window.showWarningMessage('Нет обнаруженных проблем для копирования.');
      return;
    }

    const res = this._lastResult;
    let prompt = `Пожалуйста, исправи все обнаруженные проблемы AI Slop в проекте.\n\n`;
    prompt += `📊 **Здоровье проекта:** ${res.score}/100 (${res.label || 'Качество'})\n`;
    prompt += `⚠️ **Всего замечаний:** ${res.totalIssues} (Ошибок: ${res.errorsCount}, Варнингов: ${res.warningsCount}, Инфо: ${res.infoCount})\n\n`;
    prompt += `### 📜 Список проблем по файлам:\n\n`;

    res.issues.forEach((issue, idx) => {
      const relFile = issue.relFile || issue.file;
      prompt += `${idx + 1}. \`${relFile}\` (строка ${issue.line}:${issue.column})\n`;
      prompt += `   - **Правило:** \`${issue.rule}\` [${issue.severity.toUpperCase()}]\n`;
      prompt += `   - **Сообщение:** ${issue.message}\n`;
      if (issue.help) prompt += `   - **Рекомендация:** ${issue.help}\n`;
      prompt += `\n`;
    });

    prompt += `### 🎯 Инструкция для ИИ:\n`;
    prompt += `1. Открой указанные файлы и строки.\n`;
    prompt += `2. Удали избыточные комментарии, перепиши проглоченные исключения, исправь небезопасные приведения типов и мертвый код.\n`;
    prompt += `3. Сохрани исходную логику работы проекта.`;

    vscode.env.clipboard.writeText(prompt).then(() => {
      vscode.window.showInformationMessage(`📋 Промпт со всеми ${res.totalIssues} проблемами скопирован в буфер обмена!`);
    });
  }

  private sendWorkspaceFoldersToWebview() {
    if (this._view) {
      const folders = (vscode.workspace.workspaceFolders || []).map(f => ({
        name: f.name,
        path: f.uri.fsPath
      }));

      this._view.webview.postMessage({
        type: 'updateFolders',
        folders,
        currentTargetDir: this._currentTargetDir
      });
    }
  }

  private sendResultToWebview(result: SlopScanResult) {
    if (this._view) {
      this._view.webview.postMessage({
        type: 'updateResult',
        result
      });
    }
  }

  private sendStateToWebview(stateObj: { status?: 'idle' | 'scanning'; targetDir?: string }) {
    if (this._view) {
      this._view.webview.postMessage({
        type: 'updateState',
        ...stateObj
      });
    }
  }
}
