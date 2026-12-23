import type { Checker } from "typescript/async";
import type { CallExpression, JsxElement, JsxSelfClosingElement, Node } from "typescript/ast";
import * as tsIs from "typescript/ast/is";
import type { CompilerConfig, CompilerRule } from "@render-layer/rules";
import { isSymbolFromPackage, resolveOriginSymbol } from "../../analysis/semantic.js";
import { getNodeText, getTokenStart } from "../ast-utils.js";
import type { ImportManager } from "../import-manager.js";
import type { SourcePatch } from "../patch-planner.js";

export interface CustomRulesPassContext {
  readonly checker: Checker;
  readonly source: string;
  readonly filePath: string;
  readonly imports: ImportManager;
  readonly config: CompilerConfig;
  readonly patches: SourcePatch[];
}

function getTagName(node: JsxElement | JsxSelfClosingElement): string | null {
  const tagNode = tsIs.isJsxSelfClosingElement(node)
    ? node.tagName
    : node.openingElement.tagName;
  if (tsIs.isIdentifier(tagNode)) return tagNode.text;
  return null;
}

function matchesRuleFile(rule: CompilerRule, normalizedPath: string): boolean {
  if (!rule.files) return true;
  return rule.files.test(normalizedPath);
}

/**
 * Experimental Phase 5 custom rules engine.
 * Supports symbol-verified `fromPackage` matching and narrow actions:
 * `replaceJsxChild`, `wrapExpression`, `wrapJsxComponent`, `wrapCallResult`.
 */
export async function runCustomRulesPass(
  ctx: CustomRulesPassContext,
  collected: {
    jsxChildExpressions: readonly Node[];
    jsxElements: readonly (JsxElement | JsxSelfClosingElement)[];
    callExpressions: readonly CallExpression[];
  },
): Promise<void> {
  const rules = (ctx.config.rules ?? [])
    .filter((r) => matchesRuleFile(r, ctx.filePath))
    .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  if (rules.length === 0) return;

  for (const rule of rules) {
    const { match, action } = rule;

    if (action.kind === "replaceJsxChild" || action.kind === "wrapExpression") {
      for (const jsxExpr of collected.jsxChildExpressions) {
        if (!tsIs.isJsxExpression(jsxExpr) || !jsxExpr.expression) continue;
        const inner = jsxExpr.expression;
        if (match.symbol) {
          const sym = await resolveOriginSymbol(ctx.checker, inner);
          if (!sym || sym.name !== match.symbol) continue;
          if (match.fromPackage && !(await isSymbolFromPackage(ctx.checker, sym, match.fromPackage))) {
            continue;
          }
        }
        const start = getTokenStart(ctx.source, inner);
        const text = getNodeText(ctx.source, inner);
        if (action.kind === "replaceJsxChild") {
          const alias = ctx.imports.ensureNamedImport(action.from, action.component);
          const prop = action.valueProp ?? "value";
          ctx.patches.push({
            kind: "replace",
            start,
            end: inner.end,
            content: `<${alias} ${prop}={${text}} />`,
            owner: `rule:${rule.id}`,
          });
        } else {
          const alias = ctx.imports.ensureNamedImport(action.from, action.callee);
          ctx.patches.push({
            kind: "replace",
            start,
            end: inner.end,
            content: `${alias}(${text})`,
            owner: `rule:${rule.id}`,
          });
        }
      }
      continue;
    }

    if (action.kind === "wrapJsxComponent" && match.jsxTag) {
      for (const el of collected.jsxElements) {
        if (getTagName(el) !== match.jsxTag) continue;
        if (match.fromPackage) {
          const tagNode = tsIs.isJsxSelfClosingElement(el)
            ? el.tagName
            : el.openingElement.tagName;
          const sym = await resolveOriginSymbol(ctx.checker, tagNode);
          if (!sym || !(await isSymbolFromPackage(ctx.checker, sym, match.fromPackage))) {
            continue;
          }
        }
        const start = getTokenStart(ctx.source, el);
        const text = getNodeText(ctx.source, el);
        const alias = ctx.imports.ensureNamedImport(action.from, action.component);
        ctx.patches.push({
          kind: "replace",
          start,
          end: el.end,
          content: `<${alias}>${text}</${alias}>`,
          owner: `rule:${rule.id}`,
        });
      }
      continue;
    }

    if (action.kind === "wrapCallResult" && match.callName) {
      for (const call of collected.callExpressions) {
        if (!tsIs.isIdentifier(call.expression) || call.expression.text !== match.callName) {
          continue;
        }
        if (match.fromPackage) {
          const sym = await resolveOriginSymbol(ctx.checker, call.expression);
          if (!sym || !(await isSymbolFromPackage(ctx.checker, sym, match.fromPackage))) {
            continue;
          }
        }
        const start = getTokenStart(ctx.source, call);
        const text = getNodeText(ctx.source, call);
        const alias = ctx.imports.ensureNamedImport(action.from, action.callee);
        ctx.patches.push({
          kind: "replace",
          start,
          end: call.end,
          content: `${alias}(${text})`,
          owner: `rule:${rule.id}`,
        });
      }
    }
  }
}
