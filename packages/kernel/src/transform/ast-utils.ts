import { SyntaxKind, type Node, type SourceFile } from "typescript/ast";
import * as tsIs from "typescript/ast/is";

/**
 * Walks an immutable TS 7.1 AST subtree synchronously.
 */
export function walkAst(node: Node, visit: (node: Node) => void): void {
  visit(node);
  node.forEachChild((child) => {
    walkAst(child, visit);
  });
}

/**
 * Collects all identifier texts declared or referenced in a source file so the
 * `ImportManager` can generate collision-free local aliases.
 */
export function collectIdentifiers(sourceFile: SourceFile): Set<string> {
  const names = new Set<string>();
  walkAst(sourceFile, (node) => {
    if (tsIs.isIdentifier(node)) {
      names.add(node.text);
    }
  });
  return names;
}

/**
 * Collects file-level import module specifiers for reverse dependency tracking.
 */
export function collectImportSpecifiers(sourceFile: SourceFile): string[] {
  const specifiers: string[] = [];
  for (const stmt of sourceFile.statements) {
    if (tsIs.isImportDeclaration(stmt) && tsIs.isStringLiteral(stmt.moduleSpecifier)) {
      specifiers.push(stmt.moduleSpecifier.text);
    } else if (
      tsIs.isExportDeclaration(stmt) &&
      stmt.moduleSpecifier &&
      tsIs.isStringLiteral(stmt.moduleSpecifier)
    ) {
      specifiers.push(stmt.moduleSpecifier.text);
    }
  }
  return specifiers;
}

/**
 * Returns true if the comment immediately preceding `pos` contains `@render-ignore`.
 */
export function hasRenderIgnoreComment(source: string, nodeStart: number): boolean {
  const lookbackStart = Math.max(0, nodeStart - 160);
  const prefix = source.slice(lookbackStart, nodeStart);
  return /\/\*\s*@render-ignore\s*\*\/\s*$/.test(prefix);
}

/**
 * Strips leading trivia offset from a node so patches align tightly to token text.
 */
export function getTokenStart(source: string, node: Node): number {
  let pos = node.pos;
  const end = node.end;
  while (pos < end) {
    const ch = source.charCodeAt(pos);
    // whitespace
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
      pos++;
      continue;
    }
    // line comment
    if (ch === 47 && source.charCodeAt(pos + 1) === 47) {
      const nl = source.indexOf("\n", pos + 2);
      pos = nl === -1 ? end : nl + 1;
      continue;
    }
    // block comment
    if (ch === 47 && source.charCodeAt(pos + 1) === 42) {
      const close = source.indexOf("*/", pos + 2);
      if (close === -1) break;
      pos = close + 2;
      continue;
    }
    break;
  }
  return pos;
}

export function getNodeText(source: string, node: Node): string {
  return source.slice(getTokenStart(source, node), node.end);
}

/**
 * Collects top-level binding names declared inside a function block body,
 * separated into lexical (`const`/`let`/`class`/`function`) vs `var` bindings.
 * Used by the prop-DI TDZ & shadowing guard.
 */
export function collectTopLevelBodyBindings(bodyStatements: readonly Node[]): {
  lexical: Set<string>;
  vars: Set<string>;
} {
  const lexical = new Set<string>();
  const vars = new Set<string>();

  const collectFromBindingName = (name: Node, target: Set<string>): void => {
    if (tsIs.isIdentifier(name)) {
      target.add(name.text);
    } else if (tsIs.isObjectBindingPattern(name)) {
      for (const el of name.elements) {
        if (el.name) collectFromBindingName(el.name, target);
      }
    } else if (tsIs.isArrayBindingPattern(name)) {
      for (const el of name.elements) {
        if (tsIs.isBindingElement(el) && el.name) {
          collectFromBindingName(el.name, target);
        }
      }
    }
  };

  for (const stmt of bodyStatements) {
    if (tsIs.isVariableStatement(stmt)) {
      const declList = stmt.declarationList;
      const isVar =
        declList.kind === SyntaxKind.VariableDeclarationList &&
        !(declList.flags & 1) && // NodeFlags.Let
        !(declList.flags & 2); // NodeFlags.Const
      const target = isVar ? vars : lexical;
      for (const decl of declList.declarations) {
        collectFromBindingName(decl.name, target);
      }
    } else if (tsIs.isFunctionDeclaration(stmt) && stmt.name) {
      lexical.add(stmt.name.text);
    } else if (tsIs.isClassDeclaration(stmt) && stmt.name) {
      lexical.add(stmt.name.text);
    }
  }

  return { lexical, vars };
}
