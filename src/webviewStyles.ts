export function getWebviewStyles(): string {
  return `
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
  `;
}
