import * as vscode from 'vscode';
import { exec } from 'child_process';
import * as path from 'path';

export interface SlopIssue {
  id: string;
  file: string;
  relFile: string;
  line: number;
  column: number;
  rule: string;
  engine: string;
  category: string;
  message: string;
  help?: string;
  detail?: string;
  severity: 'error' | 'warning' | 'info';
  fixable: boolean;
  snippet?: string;
}

export interface SlopScanResult {
  score: number;
  label?: string;
  passed: boolean;
  totalIssues: number;
  errorsCount: number;
  warningsCount: number;
  infoCount: number;
  filesCount: number;
  elapsed?: string;
  issues: SlopIssue[];
  rawOutput?: string;
  targetDir: string;
  timestamp: string;
}

export class SlopScanner {
  private diagnosticCollection: vscode.DiagnosticCollection;

  constructor(diagnosticCollection: vscode.DiagnosticCollection) {
    this.diagnosticCollection = diagnosticCollection;
  }

  public async runScan(targetDir: string, onProgress?: (msg: string) => void): Promise<SlopScanResult> {
    const config = vscode.workspace.getConfiguration('0xAiSlop');
    const baseCmd = config.get<string>('cliCommand') || 'npx -y aislop@latest';
    const command = `${baseCmd} scan --json`;

    if (onProgress) {
      onProgress(`Запуск сканирования в: ${targetDir}`);
    }

    return new Promise((resolve) => {
      exec(command, { cwd: targetDir, maxBuffer: 15 * 1024 * 1024 }, (error, stdout, stderr) => {
        const rawOutput = (stdout || '') + '\n' + (stderr || '');
        let result: SlopScanResult;
        
        try {
          // Extract JSON block from output
          const jsonMatch = stdout.trim().match(/\{[\s\S]*\}/) || stderr.trim().match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            result = this.normalizeResult(parsed, targetDir, rawOutput);
          } else {
            result = this.parsePlainTextOutput(rawOutput, targetDir);
          }
        } catch (e) {
          result = this.parsePlainTextOutput(rawOutput, targetDir);
        }

        this.updateDiagnostics(result);
        resolve(result);
      });
    });
  }

  public async runFix(targetDir: string, onProgress?: (msg: string) => void): Promise<{ success: boolean; message: string }> {
    const config = vscode.workspace.getConfiguration('0xAiSlop');
    const baseCmd = config.get<string>('cliCommand') || 'npx -y aislop@latest';
    const command = `${baseCmd} scan --fix`;

    if (onProgress) {
      onProgress('Применение авто-исправлений...');
    }

    return new Promise((resolve) => {
      exec(command, { cwd: targetDir, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
        if (error) {
          resolve({ success: false, message: stderr || stdout || error.message });
        } else {
          resolve({ success: true, message: stdout || 'Авто-исправления применены успешно!' });
        }
      });
    });
  }

  private normalizeResult(parsed: any, targetDir: string, rawOutput: string): SlopScanResult {
    const issues: SlopIssue[] = [];
    
    // Support aislop's standard JSON schema field: "diagnostics"
    const rawDiagnostics = parsed.diagnostics || parsed.issues || parsed.findings || parsed.results || [];
    
    let errorCnt = 0;
    let warnCnt = 0;
    let infoCnt = 0;

    for (let idx = 0; idx < rawDiagnostics.length; idx++) {
      const item = rawDiagnostics[idx];
      const filePath = item.filePath || item.file || item.path || 'unknown';
      const absPath = path.isAbsolute(filePath) ? filePath : path.join(targetDir, filePath);
      const relPath = path.isAbsolute(filePath) ? path.relative(targetDir, filePath) : filePath;
      
      const sevStr = (item.severity || 'warning').toLowerCase();
      let severity: 'error' | 'warning' | 'info' = 'warning';
      if (sevStr === 'error') {
        severity = 'error';
        errorCnt++;
      } else if (sevStr === 'info') {
        severity = 'info';
        infoCnt++;
      } else {
        severity = 'warning';
        warnCnt++;
      }

      issues.push({
        id: `issue-${idx}-${Date.now()}`,
        file: absPath,
        relFile: relPath,
        line: typeof item.line === 'number' && item.line > 0 ? item.line : 1,
        column: typeof item.column === 'number' && item.column > 0 ? item.column : 1,
        rule: item.rule || item.ruleId || 'AI Slop Rule',
        engine: item.engine || item.category || 'ai-slop',
        category: item.category || item.engine || 'AI Slop',
        message: item.message || item.description || 'Обнаружен фрагмент AI Slop',
        help: item.help,
        detail: item.detail,
        severity,
        fixable: Boolean(item.fixable),
        snippet: item.snippet
      });
    }

    const score = typeof parsed.score === 'number' ? parsed.score : (issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 5));
    const label = parsed.label || (score >= 90 ? 'Healthy' : score >= 70 ? 'Needs Attention' : 'Slop Alert');
    const summary = parsed.summary || {};
    const filesCount = typeof summary.files === 'number' ? summary.files : new Set(issues.map(i => i.file)).size;

    return {
      score,
      label,
      passed: score >= 80 && errorCnt === 0,
      totalIssues: issues.length,
      errorsCount: errorCnt,
      warningsCount: warnCnt,
      infoCount: infoCnt,
      filesCount,
      elapsed: summary.elapsed || undefined,
      issues,
      rawOutput,
      targetDir,
      timestamp: new Date().toLocaleTimeString()
    };
  }

  private parsePlainTextOutput(text: string, targetDir: string): SlopScanResult {
    const issues: SlopIssue[] = [];
    const lines = text.split('\n');
    let idx = 0;

    const lineRegex = /(?:^|\s)([\w\-.\\/]+):(\d+)(?::(\d+))?[:\s]+(?:\[(.*?)\])?\s*(.*)/;

    for (const line of lines) {
      const match = line.match(lineRegex);
      if (match) {
        const fileRel = match[1];
        if (fileRel.includes('.') && !fileRel.startsWith('http')) {
          const absPath = path.isAbsolute(fileRel) ? fileRel : path.join(targetDir, fileRel);
          const lineNum = parseInt(match[2], 10);
          const colNum = match[3] ? parseInt(match[3], 10) : 1;
          const rule = match[4] || 'ai-slop';
          const msg = match[5] || line.trim();

          issues.push({
            id: `issue-${idx++}-${Date.now()}`,
            file: absPath,
            relFile: fileRel,
            line: lineNum,
            column: colNum,
            rule,
            engine: 'ai-slop',
            category: 'AI Slop',
            message: msg,
            severity: 'warning',
            fixable: false
          });
        }
      }
    }

    const score = issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 5);

    return {
      score,
      label: score >= 80 ? 'Healthy' : 'Needs Attention',
      passed: issues.length === 0,
      totalIssues: issues.length,
      errorsCount: 0,
      warningsCount: issues.length,
      infoCount: 0,
      filesCount: new Set(issues.map(i => i.file)).size,
      issues,
      rawOutput: text,
      targetDir,
      timestamp: new Date().toLocaleTimeString()
    };
  }

  public updateDiagnostics(result: SlopScanResult) {
    this.diagnosticCollection.clear();
    const map = new Map<string, vscode.Diagnostic[]>();

    for (const issue of result.issues) {
      const uri = vscode.Uri.file(issue.file);
      const line = Math.max(0, issue.line - 1);
      const col = Math.max(0, issue.column - 1);
      const range = new vscode.Range(line, col, line, col + 100);

      let severity = vscode.DiagnosticSeverity.Warning;
      if (issue.severity === 'error') {
        severity = vscode.DiagnosticSeverity.Error;
      } else if (issue.severity === 'info') {
        severity = vscode.DiagnosticSeverity.Information;
      }

      const diagnostic = new vscode.Diagnostic(
        range,
        `[AI Slop] ${issue.rule}: ${issue.message}${issue.help ? ` (${issue.help})` : ''}`,
        severity
      );
      diagnostic.source = '0x AI Slop';

      const existing = map.get(uri.toString()) || [];
      existing.push(diagnostic);
      map.set(uri.toString(), existing);
    }

    map.forEach((diags, uriStr) => {
      this.diagnosticCollection.set(vscode.Uri.parse(uriStr), diags);
    });
  }
}
