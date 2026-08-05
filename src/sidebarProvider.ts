import * as vscode from 'vscode';
import { SlopScanner, SlopScanResult, SlopIssue } from './scanner';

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

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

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
        } catch (err: any) {
          vscode.window.showErrorMessage(`Ошибка сканирования: ${err.message || err}`);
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
    }, err => {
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
    prompt += `2. Удали избыточные комментарии, перепиши проглоченные исключения, убери нетипизированный \`as any\` и мертвый код.\n`;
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

  private _getHtmlForWebview(webview: vscode.Webview) {
    return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI Slop Inspector</title>
  <style>
    :root {
      --bg-main: var(--vscode-sideBar-background, #1e1e1e);
      --bg-card: var(--vscode-editor-background, #252526);
      --text-main: var(--vscode-foreground, #cccccc);
      --text-muted: var(--vscode-descriptionForeground, #cccccc80);
      --btn-bg: var(--vscode-button-background, #0e639c);
      --btn-fg: var(--vscode-button-foreground, #ffffff);
      --btn-hover: var(--vscode-button-hoverBackground, #1177bb);
      --btn-sec-bg: var(--vscode-button-secondaryBackground, #3a3d41);
      --btn-sec-fg: var(--vscode-button-secondaryForeground, #ffffff);
      --btn-sec-hover: var(--vscode-button-secondaryHoverBackground, #45494e);
      --border: var(--vscode-widget-border, #454545);
      --input-bg: var(--vscode-input-background, #3c3c3c);
      --input-fg: var(--vscode-input-foreground, #cccccc);
      --input-border: var(--vscode-input-border, #3c3c3c);
      --badge-bg: var(--vscode-badge-background, #4d4d4d);
      --badge-fg: var(--vscode-badge-foreground, #ffffff);
      --err-fg: var(--vscode-editorError-foreground, #f48771);
      --warn-fg: var(--vscode-editorWarning-foreground, #cca700);
      --info-fg: var(--vscode-editorInfo-foreground, #75beff);
      --font-family: var(--vscode-font-family, sans-serif);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: var(--font-family);
    }

    body {
      background-color: var(--bg-main);
      color: var(--text-main);
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 12px;
    }

    .section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .section-title {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .dir-picker {
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 8px;
    }

    .dir-select {
      width: 100%;
      padding: 5px;
      background: var(--input-bg);
      color: var(--input-fg);
      border: 1px solid var(--input-border);
      border-radius: 2px;
      font-size: 11px;
      outline: none;
    }

    .dir-btn-row {
      display: flex;
      gap: 6px;
    }

    .btn-secondary {
      flex: 1;
      padding: 5px 8px;
      background: var(--btn-sec-bg);
      color: var(--btn-sec-fg);
      border: none;
      border-radius: 2px;
      cursor: pointer;
      font-size: 11px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
    }

    .btn-secondary:hover {
      background: var(--btn-sec-hover);
    }

    .btn-primary {
      width: 100%;
      padding: 8px 12px;
      background: var(--btn-bg);
      color: var(--btn-fg);
      border: none;
      border-radius: 2px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .btn-primary:hover {
      background: var(--btn-hover);
    }

    .btn-primary.disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .summary-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .score-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .score-badge {
      font-size: 16px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 12px;
      background: var(--badge-bg);
      color: var(--badge-fg);
    }

    .score-label {
      font-weight: 600;
      font-size: 12px;
    }

    .stats-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 11px;
      color: var(--text-muted);
      border-top: 1px solid var(--border);
      padding-top: 6px;
    }

    .stat-item {
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .stat-err { color: var(--err-fg); font-weight: 600; }
    .stat-warn { color: var(--warn-fg); font-weight: 600; }
    .stat-info { color: var(--info-fg); font-weight: 600; }

    .master-prompt-btn {
      width: 100%;
      padding: 6px 10px;
      background: var(--btn-bg);
      color: var(--btn-fg);
      border: none;
      border-radius: 2px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin-top: 4px;
    }

    .master-prompt-btn:hover {
      background: var(--btn-hover);
    }

    .tabs-bar {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 4px;
    }

    .tab-btn {
      padding: 4px 8px;
      background: transparent;
      color: var(--text-muted);
      border: none;
      font-size: 11px;
      cursor: pointer;
      border-bottom: 2px solid transparent;
    }

    .tab-btn.active {
      color: var(--text-main);
      font-weight: 600;
      border-bottom-color: var(--btn-bg);
    }

    .issues-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 380px;
      overflow-y: auto;
    }

    .issue-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .issue-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }

    .issue-tag {
      font-size: 10px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 2px;
      background: var(--badge-bg);
      color: var(--badge-fg);
    }

    .issue-tag.error { color: var(--err-fg); }
    .issue-tag.warning { color: var(--warn-fg); }
    .issue-tag.info { color: var(--info-fg); }

    .issue-path {
      font-size: 11px;
      color: var(--btn-hover);
      cursor: pointer;
      text-decoration: underline;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 170px;
    }

    .issue-msg {
      font-size: 11px;
      color: var(--text-main);
      line-height: 1.3;
    }

    .issue-help {
      font-size: 10px;
      color: var(--text-muted);
      font-style: italic;
    }

    .issue-actions {
      display: flex;
      gap: 4px;
      margin-top: 4px;
    }

    .empty-box {
      text-align: center;
      padding: 24px 8px;
      color: var(--text-muted);
      font-size: 11px;
    }

    .raw-output {
      display: none;
      background: var(--input-bg);
      color: var(--input-fg);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 8px;
      font-family: monospace;
      font-size: 10px;
      max-height: 200px;
      overflow: auto;
      white-space: pre-wrap;
    }

    .footer-actions {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 4px;
    }
  </style>
</head>
<body>

  <!-- Directory Selector -->
  <div class="section">
    <div class="section-title">🎯 Проект для проверки</div>
    <div class="dir-picker">
      <select id="dirSelect" class="dir-select">
        <option value="">Выберите папку...</option>
      </select>
      <div class="dir-btn-row">
        <button id="browseBtn" class="btn-secondary">
          <span>📂 Выбрать другую папку</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Primary Scan Button -->
  <button id="scanBtn" class="btn-primary">
    <span>⚡ Сканировать Проект</span>
  </button>

  <!-- Summary Card -->
  <div id="summaryCard" class="summary-card" style="display: none;">
    <div class="score-row">
      <div class="score-label" id="scoreLabel">Оценка качества</div>
      <div class="score-badge" id="scoreBadge">100</div>
    </div>
    <div class="stats-row">
      <div class="stat-item"><span class="stat-err" id="errCnt">0</span> ошиб.</div>
      <div class="stat-item"><span class="stat-warn" id="warnCnt">0</span> варн.</div>
      <div class="stat-item"><span class="stat-info" id="infoCnt">0</span> инфо</div>
      <div class="stat-item">📁 <span id="filesCnt">0</span> файлов</div>
      <div class="stat-item" id="elapsedItem">⏱️ <span id="elapsedVal"></span></div>
    </div>

    <!-- Master Prompt Button for All Issues -->
    <button id="copyAllPromptBtn" class="master-prompt-btn">
      <span>🤖 Скопировать Промпт для ИИ (Все ошибки)</span>
    </button>
  </div>

  <!-- Filter Tabs -->
  <div id="tabsBar" class="tabs-bar" style="display: none;">
    <button class="tab-btn active" onclick="setFilter('all')">Все (<span id="tabAll">0</span>)</button>
    <button class="tab-btn" onclick="setFilter('error')">Ошибки (<span id="tabErr">0</span>)</button>
    <button class="tab-btn" onclick="setFilter('warning')">Варнинги (<span id="tabWarn">0</span>)</button>
    <button class="tab-btn" onclick="setFilter('info')">Инфо (<span id="tabInfo">0</span>)</button>
  </div>

  <!-- Issues List -->
  <div id="issuesList" class="issues-list">
    <div class="empty-box">
      Выберите директорию проекта и нажмите «Сканировать Проект».
    </div>
  </div>

  <!-- Footer Actions -->
  <div id="footerActions" class="footer-actions" style="display: none;">
    <button id="toggleRawBtn" class="btn-secondary" onclick="toggleRawOutput()">
      <span>📋 Показать логи CLI (Raw Log)</span>
    </button>
    <pre id="rawOutput" class="raw-output"></pre>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let currentResult = null;
    let currentFilter = 'all';
    let availableFolders = [];
    let selectedDir = '';

    document.getElementById('browseBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'selectFolder' });
    });

    document.getElementById('dirSelect').addEventListener('change', (e) => {
      selectedDir = e.target.value;
      vscode.postMessage({ type: 'changeTargetDir', dir: selectedDir });
    });

    document.getElementById('scanBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'triggerScan', targetDir: selectedDir });
    });

    document.getElementById('copyAllPromptBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'copyAllAiPrompt' });
    });

    window.addEventListener('message', event => {
      const msg = event.data;
      switch (msg.type) {
        case 'updateFolders':
          availableFolders = msg.folders || [];
          selectedDir = msg.currentTargetDir || (availableFolders[0] ? availableFolders[0].path : '');
          renderFolderSelect();
          break;

        case 'updateState':
          if (msg.targetDir) {
            selectedDir = msg.targetDir;
            renderFolderSelect();
          }
          if (msg.status === 'scanning') {
            const btn = document.getElementById('scanBtn');
            btn.classList.add('disabled');
            btn.innerHTML = '<span>⏳ Сканирование...</span>';
          } else if (msg.status === 'idle') {
            resetButtons();
          }
          break;

        case 'updateResult':
          resetButtons();
          currentResult = msg.result;
          if (currentResult && currentResult.targetDir) {
            selectedDir = currentResult.targetDir;
            renderFolderSelect();
          }
          renderResult();
          break;
      }
    });

    function resetButtons() {
      const btn = document.getElementById('scanBtn');
      btn.classList.remove('disabled');
      btn.innerHTML = '<span>⚡ Сканировать Проект</span>';
    }

    function renderFolderSelect() {
      const select = document.getElementById('dirSelect');
      select.innerHTML = '';

      let found = false;
      availableFolders.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.path;
        opt.innerText = f.name + ' (' + f.path + ')';
        if (f.path === selectedDir) {
          opt.selected = true;
          found = true;
        }
        select.appendChild(opt);
      });

      if (selectedDir && !found) {
        const customOpt = document.createElement('option');
        customOpt.value = selectedDir;
        customOpt.innerText = '📁 ' + selectedDir;
        customOpt.selected = true;
        select.appendChild(customOpt);
      }
    }

    function renderResult() {
      if (!currentResult) return;

      document.getElementById('summaryCard').style.display = 'flex';
      document.getElementById('tabsBar').style.display = 'flex';
      document.getElementById('footerActions').style.display = 'flex';

      document.getElementById('scoreBadge').innerText = currentResult.score;
      document.getElementById('scoreLabel').innerText = (currentResult.label || 'Качество') + ' (' + currentResult.score + '/100)';

      document.getElementById('errCnt').innerText = currentResult.errorsCount || 0;
      document.getElementById('warnCnt').innerText = currentResult.warningsCount || 0;
      document.getElementById('infoCnt').innerText = currentResult.infoCount || 0;
      document.getElementById('filesCnt').innerText = currentResult.filesCount || 0;

      if (currentResult.elapsed) {
        document.getElementById('elapsedItem').style.display = 'flex';
        document.getElementById('elapsedVal').innerText = currentResult.elapsed;
      } else {
        document.getElementById('elapsedItem').style.display = 'none';
      }

      document.getElementById('tabAll').innerText = currentResult.totalIssues || 0;
      document.getElementById('tabErr').innerText = currentResult.errorsCount || 0;
      document.getElementById('tabWarn').innerText = currentResult.warningsCount || 0;
      document.getElementById('tabInfo').innerText = currentResult.infoCount || 0;

      document.getElementById('rawOutput').innerText = currentResult.rawOutput || 'Нет логов.';

      renderIssues();
    }

    function setFilter(filter) {
      currentFilter = filter;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      event.target.classList.add('active');
      renderIssues();
    }

    function renderIssues() {
      const container = document.getElementById('issuesList');
      container.innerHTML = '';

      if (!currentResult || !currentResult.issues) return;

      const filtered = currentResult.issues.filter(i => {
        if (currentFilter === 'error') return i.severity === 'error';
        if (currentFilter === 'warning') return i.severity === 'warning';
        if (currentFilter === 'info') return i.severity === 'info';
        return true;
      });

      if (filtered.length === 0) {
        container.innerHTML = \`
          <div class="empty-box">
            Проблем выбранной категории не обнаружено.
          </div>
        \`;
        return;
      }

      filtered.forEach(issue => {
        const card = document.createElement('div');
        card.className = 'issue-card';

        const openBtn = document.createElement('button');
        openBtn.className = 'btn-secondary';
        openBtn.style.padding = '2px 6px';
        openBtn.style.fontSize = '10px';
        openBtn.innerText = '📍 Перейти к коду';
        openBtn.onclick = () => {
          vscode.postMessage({ type: 'openFile', file: issue.file, line: issue.line });
        };

        const copyBtn = document.createElement('button');
        copyBtn.className = 'btn-secondary';
        copyBtn.style.padding = '2px 6px';
        copyBtn.style.fontSize = '10px';
        copyBtn.innerText = '🤖 Скопировать Промпт';
        copyBtn.onclick = () => {
          vscode.postMessage({ type: 'copyAiPrompt', issue: issue });
        };

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'issue-actions';
        actionsDiv.appendChild(openBtn);
        actionsDiv.appendChild(copyBtn);

        card.innerHTML = \`
          <div class="issue-top">
            <span class="issue-tag \${issue.severity}">\${escapeHtml(issue.rule)}</span>
            <span class="issue-path" title="\${escapeHtml(issue.file)}">
              \${escapeHtml(issue.relFile || issue.file)}:\${issue.line}
            </span>
          </div>
          <div class="issue-msg">\${escapeHtml(issue.message)}</div>
          \${issue.help ? \`<div class="issue-help">💡 \${escapeHtml(issue.help)}</div>\` : ''}
        \`;

        // Attach path click listener safely
        const pathSpan = card.querySelector('.issue-path');
        if (pathSpan) {
          pathSpan.onclick = () => {
            vscode.postMessage({ type: 'openFile', file: issue.file, line: issue.line });
          };
        }

        card.appendChild(actionsDiv);
        container.appendChild(card);
      });
    }

    function toggleRawOutput() {
      const el = document.getElementById('rawOutput');
      const btn = document.getElementById('toggleRawBtn');
      if (el.style.display === 'block') {
        el.style.display = 'none';
        btn.innerText = '📋 Показать логи CLI (Raw Log)';
      } else {
        el.style.display = 'block';
        btn.innerText = '📋 Скрыть логи CLI';
      }
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
  </script>
</body>
</html>`;
  }
}
