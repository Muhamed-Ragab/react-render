export type DiagnosticSeverity = "error" | "warn" | "info";

export type DiagnosticPass =
  | "kernel"
  | "patch-planner"
  | "branded-render"
  | "prop-di"
  | "auto-token"
  | "rules";

export interface KernelDiagnostic {
  readonly code: string;
  readonly severity: DiagnosticSeverity;
  readonly message: string;
  readonly filePath: string;
  readonly start: number;
  readonly length: number;
  readonly hint?: string;
  readonly pass: DiagnosticPass;
}

export function createDiagnostic(
  diag: KernelDiagnostic,
): KernelDiagnostic {
  return diag;
}

export function getLineAndColumn(
  source: string,
  offset: number,
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (source.charCodeAt(i) === 10 /* \n */) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

export function formatCodeFrame(
  source: string,
  diagnostic: KernelDiagnostic,
): string {
  const { line, column } = getLineAndColumn(source, diagnostic.start);
  const lines = source.split(/\r?\n/);
  const lineText = lines[line - 1] ?? "";
  const pointerLen = Math.max(1, Math.min(diagnostic.length || 1, lineText.length - column + 1));
  const gutter = String(line).padStart(4, " ");
  const blankGutter = "    ";
  const caretLine = `${" ".repeat(Math.max(0, column - 1))}${"^".repeat(pointerLen)}`;

  const parts = [
    `${diagnostic.severity.toUpperCase()} [${diagnostic.code}] (${diagnostic.pass}) ${diagnostic.filePath}:${line}:${column}`,
    `  ${diagnostic.message}`,
    `${gutter} | ${lineText}`,
    `${blankGutter} | ${caretLine}`,
  ];
  if (diagnostic.hint) {
    parts.push(`  hint: ${diagnostic.hint}`);
  }
  return parts.join("\n");
}
