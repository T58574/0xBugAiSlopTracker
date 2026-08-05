import * as vscode from 'vscode';
import { SlopScanner, SlopScanResult, SlopIssue } from './scanner';
import * as path from 'path';

export class AiSlopSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = '0x-ai-slop-sidebar';
  private _view?: vscode.WebviewView;
  private _scanner: SlopScanner;
  private _lastResult?: SlopScanResult;
  private _isScanning: boolean = false;

  constructor(
    private readonly _extensionUri: vscode.Uri,
    scanner: SlopScanner
  ) {
    this._scanner = scanner;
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

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (data) => {
      switch (data.type) {
        case 'triggerScan': {
          await this.executeScan();
          break;
        }
        case 'triggerFix': {
          await this.executeFix();
          break;
        }
        case 'openFile': {
          if (data.file && data.line) {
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
      }
    });

    // Auto load last result if available
    if (this._lastResult) {
      this.sendResultToWebview(this._lastResult);
    }
  }

  public async executeScan() {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      vscode.window.showWarningMessage('0x AI Slop: Откройте папку проекта для сканирования.');
      return;
    }

    const rootPath = workspaceFolders[0].uri.fsPath;
    this._isScanning = true;
    this.sendStateToWebview('scanning');

    vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: '0x AI Slop: Проверка кода на AI Slop...',
        cancellable: false
      },
      async (progress) => {
        try {
          const result = await this._scanner.runScan(rootPath, (msg) => progress.report({ message: msg }));
          this._lastResult = result;
          this.sendResultToWebview(result);
          
          if (result.totalIssues === 0) {
            vscode.window.showInformationMessage(`0x AI Slop: Чистый код! Качество ${result.score}/100.`);
          } else {
            vscode.window.showWarningMessage(`0x AI Slop: Найдено ${result.totalIssues} проблем(ы). Оценка: ${result.score}/100.`);
          }
        } catch (err: any) {
          vscode.window.showErrorMessage(`Ошибка сканирования: ${err.message || err}`);
          this.sendStateToWebview('idle');
        } finally {
          this._isScanning = false;
        }
      }
    );
  }

  public async executeFix() {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) return;

    const rootPath = workspaceFolders[0].uri.fsPath;
    this.sendStateToWebview('fixing');

    const fixRes = await this._scanner.runFix(rootPath);
    if (fixRes.success) {
      vscode.window.showInformationMessage('0x AI Slop: Авто-исправления применены! Запуск повторной проверки...');
      await this.executeScan();
    } else {
      vscode.window.showErrorMessage(`0x AI Slop Авто-фикс: ${fixRes.message}`);
      this.sendStateToWebview('idle');
    }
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
    });
  }

  private copyAiPromptForIssue(issue: SlopIssue) {
    const relPath = vscode.workspace.workspaceFolders ? path.relative(vscode.workspace.workspaceFolders[0].uri.fsPath, issue.file) : issue.file;
    const prompt = `Пожалуйста, исправи проблему AI Slop в проекте:\n\n` +
      `- Файл: \`${relPath}\` (строка ${issue.line})\n` +
      `- Правило: \`${issue.rule}\`\n` +
      `- Описание: ${issue.message}\n` +
      (issue.snippet ? `- Фрагмент кода: \`\`\`\n${issue.snippet}\n\`\`\`\n` : '') +
      `Сделай код чистым, убереги от избыточных комментариев, swallowed exceptions и прочего AI Slop.`;

    vscode.env.clipboard.writeText(prompt);
    vscode.window.showInformationMessage('📋 AI Промпт скопирован в буфер обмена!');
  }

  private sendResultToWebview(result: SlopScanResult) {
    if (this._view) {
      this._view.webview.postMessage({
        type: 'updateResult',
        result
      });
    }
  }

  private sendStateToWebview(state: 'idle' | 'scanning' | 'fixing') {
    if (this._view) {
      this._view.webview.postMessage({
        type: 'updateState',
        state
      });
    }
  }

  private _getHtmlForWebview(webview: vscode.Webview) {
    return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI Slop Inspector</title>
  <style>
    :root {
      --bg-primary: var(--vscode-sideBar-background, #1e1e2e);
      --bg-card: var(--vscode-editor-background, #181825);
      --text-main: var(--vscode-foreground, #cdd6f4);
      --text-muted: var(--vscode-descriptionForeground, #a6adc8);
      --accent: var(--vscode-button-background, #89b4fa);
      --accent-hover: var(--vscode-button-hoverBackground, #b4befe);
      --border-color: var(--vscode-widget-border, #313244);
      --error-color: #f38ba8;
      --warn-color: #f9e2af;
      --success-color: #a6e3a1;
      --font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: var(--font-family);
    }

    body {
      background-color: var(--bg-primary);
      color: var(--text-main);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      font-size: 13px;
    }

    /* Main Header & One-Click Button */
    .header {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .title-row h2 {
      font-size: 15px;
      font-weight: 700;
      background: linear-gradient(135deg, #a6e3a1 0%, #89b4fa 50%, #cba6f7 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .scan-btn {
      width: 100%;
      padding: 10px 14px;
      border: none;
      border-radius: 8px;
      background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #d946ef 100%);
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      box-shadow: 0 4px 14px rgba(139, 92, 246, 0.35);
      transition: all 0.2s ease;
    }

    .scan-btn:hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 20px rgba(139, 92, 246, 0.5);
      opacity: 0.95;
    }

    .scan-btn:active {
      transform: translateY(0);
    }

    .scan-btn.scanning {
      background: #45475a;
      cursor: not-allowed;
      box-shadow: none;
    }

    /* Score Gauge Card */
    .score-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .score-ring {
      position: relative;
      width: 64px;
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .score-value {
      font-size: 18px;
      font-weight: 800;
    }

    .score-details {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .score-status {
      font-weight: 600;
      font-size: 13px;
    }

    .stats-row {
      display: flex;
      gap: 12px;
      font-size: 11px;
      color: var(--text-muted);
      margin-top: 2px;
    }

    .stat-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    .dot.error { background-color: var(--error-color); }
    .dot.warn { background-color: var(--warn-color); }
    .dot.success { background-color: var(--success-color); }

    /* Filters & Controls */
    .controls-bar {
      display: flex;
      gap: 6px;
    }

    .filter-btn {
      flex: 1;
      padding: 5px 8px;
      border: 1px solid var(--border-color);
      background: transparent;
      color: var(--text-muted);
      border-radius: 6px;
      font-size: 11px;
      cursor: pointer;
      text-align: center;
    }

    .filter-btn.active {
      background: var(--border-color);
      color: var(--text-main);
      font-weight: 600;
    }

    /* Bug Tracker Issue List */
    .issues-container {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 420px;
      overflow-y: auto;
      padding-right: 2px;
    }

    .issue-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 0.2s;
    }

    .issue-card:hover {
      border-color: var(--accent);
    }

    .issue-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .issue-rule {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .issue-rule.error {
      background: rgba(243, 139, 168, 0.15);
      color: var(--error-color);
      border: 1px solid rgba(243, 139, 168, 0.3);
    }

    .issue-rule.warning {
      background: rgba(249, 226, 175, 0.15);
      color: var(--warn-color);
      border: 1px solid rgba(249, 226, 175, 0.3);
    }

    .issue-location {
      font-size: 11px;
      color: var(--accent);
      cursor: pointer;
      text-decoration: underline;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 170px;
    }

    .issue-msg {
      font-size: 12px;
      color: var(--text-main);
      line-height: 1.4;
    }

    .issue-actions {
      display: flex;
      gap: 6px;
      margin-top: 4px;
    }

    .action-btn {
      padding: 4px 8px;
      font-size: 10px;
      border-radius: 4px;
      border: 1px solid var(--border-color);
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .action-btn:hover {
      background: var(--border-color);
      color: var(--text-main);
    }

    .empty-state {
      text-align: center;
      padding: 30px 10px;
      color: var(--text-muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .empty-icon {
      font-size: 32px;
    }

    /* Footer Fix All */
    .footer-bar {
      display: flex;
      gap: 8px;
      margin-top: 4px;
    }

    .fix-btn {
      flex: 1;
      padding: 8px;
      border-radius: 6px;
      border: 1px solid #a855f7;
      background: rgba(168, 85, 247, 0.1);
      color: #c084fc;
      font-weight: 600;
      font-size: 11px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .fix-btn:hover {
      background: rgba(168, 85, 247, 0.25);
    }
  </style>
</head>
<body>

  <div class="header">
    <div class="title-row">
      <h2>🛡️ 0x AI Slop Tracker</h2>
    </div>
    <button id="scanBtn" class="scan-btn">
      <span>⚡ Сканировать Проект (1-Click)</span>
    </button>
  </div>

  <div class="score-card" id="scoreCard" style="display: none;">
    <div class="score-ring">
      <div class="score-value" id="scoreValue">100</div>
    </div>
    <div class="score-details">
      <div class="score-status" id="scoreStatus">Код чисто!</div>
      <div class="stats-row">
        <span class="stat-badge"><i class="dot error"></i> <span id="errCount">0</span> Ошибок</span>
        <span class="stat-badge"><i class="dot warn"></i> <span id="warnCount">0</span> Варнингов</span>
      </div>
    </div>
  </div>

  <div class="controls-bar" id="controlsBar" style="display: none;">
    <button class="filter-btn active" onclick="filterIssues('all')">Все (<span id="allTabCount">0</span>)</button>
    <button class="filter-btn" onclick="filterIssues('error')">Ошибки (<span id="errTabCount">0</span>)</button>
    <button class="filter-btn" onclick="filterIssues('warning')">Варнинги (<span id="warnTabCount">0</span>)</button>
  </div>

  <div class="issues-container" id="issuesList">
    <div class="empty-state">
      <div class="empty-icon">🔍</div>
      <div>Нажмите «Сканировать Проект», чтобы запустить инспектор AI Slop.</div>
    </div>
  </div>

  <div class="footer-bar" id="footerBar" style="display: none;">
    <button id="fixAllBtn" class="fix-btn">
      <span>🪄 Авто-исправление (npx aislop --fix)</span>
    </button>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let currentIssues = [];
    let currentFilter = 'all';

    document.getElementById('scanBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'triggerScan' });
    });

    document.getElementById('fixAllBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'triggerFix' });
    });

    window.addEventListener('message', event => {
      const message = event.data;
      switch (message.type) {
        case 'updateState':
          if (message.state === 'scanning') {
            const btn = document.getElementById('scanBtn');
            btn.classList.add('scanning');
            btn.innerHTML = '<span>⏳ Сканирование...</span>';
          } else if (message.state === 'fixing') {
            const btn = document.getElementById('fixAllBtn');
            btn.innerHTML = '<span>⏳ Исправление...</span>';
          }
          break;

        case 'updateResult':
          const btn = document.getElementById('scanBtn');
          btn.classList.remove('scanning');
          btn.innerHTML = '<span>⚡ Сканировать Проект (1-Click)</span>';

          const fixBtn = document.getElementById('fixAllBtn');
          fixBtn.innerHTML = '<span>🪄 Авто-исправление (npx aislop --fix)</span>';

          renderResult(message.result);
          break;
      }
    });

    function renderResult(result) {
      document.getElementById('scoreCard').style.display = 'flex';
      document.getElementById('controlsBar').style.display = 'flex';
      document.getElementById('footerBar').style.display = 'flex';

      const scoreVal = document.getElementById('scoreValue');
      scoreVal.innerText = result.score;

      const scoreStat = document.getElementById('scoreStatus');
      if (result.score >= 90) {
        scoreStat.innerText = '🟢 Отличное качество!';
        scoreStat.style.color = 'var(--success-color)';
      } else if (result.score >= 70) {
        scoreStat.innerText = '🟡 Требует внимания';
        scoreStat.style.color = 'var(--warn-color)';
      } else {
        scoreStat.innerText = '🔴 Много AI Slop!';
        scoreStat.style.color = 'var(--error-color)';
      }

      document.getElementById('errCount').innerText = result.errorsCount;
      document.getElementById('warnCount').innerText = result.warningsCount;

      document.getElementById('allTabCount').innerText = result.totalIssues;
      document.getElementById('errTabCount').innerText = result.errorsCount;
      document.getElementById('warnTabCount').innerText = result.warningsCount;

      currentIssues = result.issues || [];
      renderIssueList();
    }

    function filterIssues(filter) {
      currentFilter = filter;
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      event.target.classList.add('active');
      renderIssueList();
    }

    function renderIssueList() {
      const container = document.getElementById('issuesList');
      container.innerHTML = '';

      const filtered = currentIssues.filter(i => {
        if (currentFilter === 'error') return i.severity === 'error';
        if (currentFilter === 'warning') return i.severity === 'warning';
        return true;
      });

      if (filtered.length === 0) {
        container.innerHTML = \`
          <div class="empty-state">
            <div class="empty-icon">🎉</div>
            <div>Проблем не обнаружено!</div>
          </div>
        \`;
        return;
      }

      filtered.forEach(issue => {
        const card = document.createElement('div');
        card.className = 'issue-card';

        const fileName = issue.file.split(/[\\\\/]/).pop() || issue.file;

        card.innerHTML = \`
          <div class="issue-header">
            <span class="issue-rule \${issue.severity}">\${issue.rule}</span>
            <span class="issue-location" title="\${issue.file}">\${fileName}:\${issue.line}</span>
          </div>
          <div class="issue-msg">\${issue.message}</div>
          <div class="issue-actions">
            <button class="action-btn" onclick="openFile('\${escapeJs(issue.file)}', \${issue.line})">
              📍 Перейти
            </button>
            <button class="action-btn" onclick="copyPrompt(\${escapeJs(JSON.stringify(issue))})">
              🤖 Скопировать AI Промпт
            </button>
          </div>
        \`;
        container.appendChild(card);
      });
    }

    function openFile(file, line) {
      vscode.postMessage({ type: 'openFile', file, line });
    }

    function copyPrompt(issue) {
      vscode.postMessage({ type: 'copyAiPrompt', issue });
    }

    function escapeJs(str) {
      return String(str).replace(/'/g, "\\\\'");
    }
  </script>
</body>
</html>`;
  }
}
