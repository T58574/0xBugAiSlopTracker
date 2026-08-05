import * as vscode from 'vscode';
import { exec } from 'child_process';
import * as path from 'path';

export interface SlopIssue {
  id: string;
  file: string;
  line: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  rule: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
  snippet?: string;
}

export interface SlopScanResult {
  score: number;
  passed: boolean;
  totalIssues: number;
  errorsCount: number;
  warningsCount: number;
  issues: SlopIssue[];
  rawOutput?: string;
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
      onProgress('Запуск сканирования AI Slop...');
    }

    return new Promise((resolve) => {
      exec(command, { cwd: targetDir, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
        let result: SlopScanResult;
        
        try {
          const rawText = stdout.trim() || stderr.trim();
          // Find json block if surrounded by non-json logs
          const jsonMatch = rawText.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            result = this.normalizeResult(parsed, targetDir, rawText);
          } else {
            // Fallback parsing if stdout is plain text or json parsing fails
            result = this.parsePlainTextOutput(stdout + '\n' + stderr, targetDir);
          }
        } catch (e) {
          result = this.parsePlainTextOutput(stdout + '\n' + stderr, targetDir);
        }

        this.updateDiagnostics(result, targetDir);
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
      exec(command, { cwd: targetDir }, (error, stdout, stderr) => {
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
    
    // Check common JSON schemas returned by aislop
    const rawIssues = parsed.issues || parsed.findings || parsed.violations || parsed.results || [];
    
    let errorCnt = 0;
    let warnCnt = 0;

    for (let idx = 0; idx < rawIssues.length; idx++) {
      const item = rawIssues[idx];
      const filePath = item.file || item.filename || item.path || 'unknown';
      const absPath = path.isAbsolute(filePath) ? filePath : path.join(targetDir, filePath);
      const severity = item.severity === 'error' ? 'error' : item.severity === 'info' ? 'info' : 'warning';
      
      if (severity === 'error') errorCnt++;
      else warnCnt++;

      issues.push({
        id: `issue-${idx}-${Date.now()}`,
        file: absPath,
        line: typeof item.line === 'number' ? item.line : (item.lineNumber || 1),
        column: typeof item.column === 'number' ? item.column : 1,
        rule: item.rule || item.ruleId || item.code || 'AI Slop Violation',
        message: item.message || item.description || item.reason || 'Обнаружен фрагмент AI Slop',
        severity,
        snippet: item.snippet || item.context
      });
    }

    const score = typeof parsed.score === 'number' ? parsed.score : (issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 5));

    return {
      score,
      passed: score >= 80 && errorCnt === 0,
      totalIssues: issues.length,
      errorsCount: errorCnt,
      warningsCount: warnCnt,
      issues,
      rawOutput,
      timestamp: new Date().toLocaleTimeString()
    };
  }

  private parsePlainTextOutput(text: string, targetDir: string): SlopScanResult {
    const issues: SlopIssue[] = [];
    const lines = text.split('\n');
    let idx = 0;

    // Line regex match for file:line:col or file:line
    const lineRegex = /(?:^|\s)([\w\-.\\/]+):(\d+)(?::(\d+))?[:\s]+(?:\[(.*?)\])?\s*(.*)/;

    for (const line of lines) {
      const match = line.match(lineRegex);
      if (match) {
        const fileRel = match[1];
        if (fileRel.includes('.') && !fileRel.startsWith('http')) {
          const absPath = path.isAbsolute(fileRel) ? fileRel : path.join(targetDir, fileRel);
          const lineNum = parseInt(match[2], 10);
          const colNum = match[3] ? parseInt(match[3], 10) : 1;
          const rule = match[4] || 'AI Slop Rule';
          const msg = match[5] || line.trim();

          issues.push({
            id: `issue-${idx++}-${Date.now()}`,
            file: absPath,
            line: lineNum,
            column: colNum,
            rule,
            message: msg,
            severity: 'warning'
          });
        }
      }
    }

    const score = issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 5);

    return {
      score,
      passed: issues.length === 0,
      totalIssues: issues.length,
      errorsCount: 0,
      warningsCount: issues.length,
      issues,
      rawOutput: text,
      timestamp: new Date().toLocaleTimeString()
    };
  }

  public updateDiagnostics(result: SlopScanResult, targetDir: string) {
    this.diagnosticCollection.clear();
    const map = new Map<string, vscode.Diagnostic[]>();

    for (const issue of result.issues) {
      const uri = vscode.Uri.file(issue.file);
      const line = Math.max(0, issue.line - 1);
      const col = Math.max(0, (issue.column || 1) - 1);
      const range = new vscode.Range(line, col, line, col + 100);

      const severity = issue.severity === 'error' 
        ? vscode.DiagnosticSeverity.Error 
        : vscode.DiagnosticSeverity.Warning;

      const diagnostic = new vscode.Diagnostic(
        range,
        `[AI Slop] ${issue.rule}: ${issue.message}`,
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
