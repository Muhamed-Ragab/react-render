import type { Checker } from "typescript/async";
import { SyntaxKind, type Expression, type Node } from "typescript/ast";
import * as tsIs from "typescript/ast/is";
import type { CompilerConfig } from "@render-layer/rules";
import { isNamedHelperCall, resolveBrandForType } from "../../analysis/semantic.js";
import { createDiagnostic, type KernelDiagnostic } from "../../diagnostics/index.js";
import { getNodeText, getTokenStart, hasRenderIgnoreComment } from "../ast-utils.js";
import type { ImportManager } from "../import-manager.js";
import type { SourcePatch } from "../patch-planner.js";

export interface BrandedRenderPassContext {
  readonly checker: Checker;
  readonly source: string;
  readonly filePath: string;
  readonly imports: ImportManager;
  readonly config: CompilerConfig;
  readonly patches: SourcePatch[];
  readonly diagnostics: KernelDiagnostic[];
}

function unwrapParens(expr: Expression): Expression {
  let cur = expr;
  while (tsIs.isParenthesizedExpression(cur)) {
    cur = cur.expression;
  }
  return cur;
}

/**
 * Checks whether an expression is a call to `raw(...)` from `@render-layer/core`.
 */
async function isRawEscapeCall(checker: Checker, expr: Expression): Promise<boolean> {
  if (!tsIs.isCallExpression(expr)) return false;
  return isNamedHelperCall(checker, expr.expression, "raw", "@render-layer/core");
}

/**
 * Evaluates a single JSX child expression, descending into logical `&&` and
 * conditional `?:` branches per the v2 architecture spec.
 */
async function processJsxChildExpression(
  ctx: BrandedRenderPassContext,
  expr: Expression,
  containerStart: number,
  replaceContainerNode?: Node,
): Promise<void> {
  const inner = unwrapParens(expr);
  const exprStart = getTokenStart(ctx.source, inner);

  // Skip /* @render-ignore */ immediately preceding either the `{` or expression
  if (
    hasRenderIgnoreComment(ctx.source, containerStart) ||
    hasRenderIgnoreComment(ctx.source, exprStart)
  ) {
    return;
  }

  // Skip symbol-verified raw(...) escape hatch
  if (await isRawEscapeCall(ctx.checker, inner)) {
    return;
  }

  // Conditional branch descent: `cond ? a : b`
  if (tsIs.isConditionalExpression(inner)) {
    await processJsxChildExpression(ctx, inner.whenTrue, getTokenStart(ctx.source, inner.whenTrue));
    await processJsxChildExpression(
      ctx,
      inner.whenFalse,
      getTokenStart(ctx.source, inner.whenFalse),
    );
    return;
  }

  // Logical AND descent: `cond && expr`
  if (
    tsIs.isBinaryExpression(inner) &&
    inner.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken
  ) {
    await processJsxChildExpression(ctx, inner.right, getTokenStart(ctx.source, inner.right));
    return;
  }

  // Template literal warning when a branded value is interpolated
  if (tsIs.isTemplateExpression(inner)) {
    const policy = ctx.config.diagnostics?.templateLiteralBrand ?? "warn";
    if (policy !== "off") {
      for (const span of inner.templateSpans) {
        const spanType = await ctx.checker.getTypeAtLocation(span.expression);
        const res = await resolveBrandForType(ctx.checker, spanType);
        if (res.kind === "branded" && res.brand) {
          ctx.diagnostics.push(
            createDiagnostic({
              code: "RL_BRAND_IN_TEMPLATE_LITERAL",
              severity: policy === "error" ? "error" : "warn",
              message: `Branded value "${res.brand}" is interpolated inside a JSX template literal and will not be auto-rendered.`,
              filePath: ctx.filePath,
              start: getTokenStart(ctx.source, span.expression),
              length: span.expression.end - getTokenStart(ctx.source, span.expression),
              hint: `Render it as a separate JSX child expression instead: {value}`,
              pass: "branded-render",
            }),
          );
        }
      }
    }
    return;
  }

  const exprType = await ctx.checker.getTypeAtLocation(inner);

  // Arrays of branded primitives are explicitly NOT auto-transformed in v1
  if (await ctx.checker.isArrayType(exprType)) {
    return;
  }

  const resolution = await resolveBrandForType(ctx.checker, exprType);

  if (resolution.kind === "branded" && resolution.brand) {
    const autoRenderAlias = ctx.imports.ensureNamedImport(
      "@render-layer/react/render",
      "AutoRender",
      "__rl_AutoRender",
    );
    const valueText = getNodeText(ctx.source, inner);
    const replaceStart = replaceContainerNode
      ? getTokenStart(ctx.source, replaceContainerNode)
      : exprStart;
    const replaceEnd = replaceContainerNode ? replaceContainerNode.end : inner.end;
    ctx.patches.push({
      kind: "replace",
      start: replaceStart,
      end: replaceEnd,
      content: `<${autoRenderAlias} brand="${resolution.brand}" value={${valueText}} />`,
      owner: "branded-render",
    });
    return;
  }

  if (resolution.kind === "mixed") {
    const policy = ctx.config.diagnostics?.mixedBrandUnion ?? "warn";
    if (policy !== "off") {
      ctx.diagnostics.push(
        createDiagnostic({
          code: "RL_MIXED_BRAND_UNION",
          severity: policy === "error" ? "error" : "warn",
          message: resolution.reason ?? "Mixed branded union skipped by auto-render.",
          filePath: ctx.filePath,
          start: exprStart,
          length: inner.end - exprStart,
          hint: "Narrow the type to a single brand or wrap with raw() to opt out.",
          pass: "branded-render",
        }),
      );
    }
  }
}

/**
 * Runs the branded-value auto-render pass on all collected `JsxExpression`
 * nodes that are strictly in JSX child position (never attributes or spreads).
 */
export async function runBrandedRenderPass(
  ctx: BrandedRenderPassContext,
  jsxChildExpressions: readonly Node[],
): Promise<void> {
  for (const node of jsxChildExpressions) {
    if (!tsIs.isJsxExpression(node) || !node.expression) continue;
    await processJsxChildExpression(ctx, node.expression, getTokenStart(ctx.source, node), node);
  }
}
