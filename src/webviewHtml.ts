import { getWebviewStyles } from './webviewStyles';

export function getWebviewContent(): string {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI Slop Inspector</title>
  <style>
    ${getWebviewStyles()}
  </style>
</head>
<body>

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

  <button id="scanBtn" class="btn-primary">
    <span>⚡ Сканировать Проект</span>
  </button>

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

    <button id="copyAllPromptBtn" class="master-prompt-btn">
      <span>🤖 Скопировать Промпт для ИИ (Все ошибки)</span>
    </button>
  </div>

  <div id="tabsBar" class="tabs-bar" style="display: none;">
    <button class="tab-btn active" onclick="setFilter('all')">Все (<span id="tabAll">0</span>)</button>
    <button class="tab-btn" onclick="setFilter('error')">Ошибки (<span id="tabErr">0</span>)</button>
    <button class="tab-btn" onclick="setFilter('warning')">Варнинги (<span id="tabWarn">0</span>)</button>
    <button class="tab-btn" onclick="setFilter('info')">Инфо (<span id="tabInfo">0</span>)</button>
  </div>

  <div id="issuesList" class="issues-list">
    <div class="empty-box">
      Выберите директорию проекта и нажмите «Сканировать Проект».
    </div>
  </div>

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
