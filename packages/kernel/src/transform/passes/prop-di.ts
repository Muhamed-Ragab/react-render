import type { Checker } from "typescript/async";
import {
  SyntaxKind,
  type ArrowFunction,
  type BindingElement,
  type CallExpression,
  type Expression,
  type FunctionDeclaration,
  type FunctionExpression,
  type Node,
  type ObjectBindingPattern,
  type ParameterDeclaration,
} from "typescript/ast";
import * as tsIs from "typescript/ast/is";
import { isNamedHelperCall, resolveAutoTokenType } from "../../analysis/semantic.js";
import { createDiagnostic, type KernelDiagnostic } from "../../diagnostics/index.js";
import { collectTopLevelBodyBindings, getNodeText, getTokenStart, walkAst } from "../ast-utils.js";
import type { ImportManager } from "../import-manager.js";
import type { SourcePatch } from "../patch-planner.js";

export interface PropDIPassContext {
  readonly checker: Checker;
  readonly projectId: string;
  readonly source: string;
  readonly filePath: string;
  readonly imports: ImportManager;
  readonly patches: SourcePatch[];
  readonly diagnostics: KernelDiagnostic[];
}

type SupportedFunctionNode = FunctionDeclaration | FunctionExpression | ArrowFunction;

interface InjectedParamInfo {
  readonly element: BindingElement;
  readonly propName: string;
  readonly localName: string;
  readonly call: CallExpression;
  readonly tokenExpr: string;
}

function isPascalCase(name: string): boolean {
  return /^[A-Z]/.test(name);
}

/**
 * Checks whether a function declaration/expression is a supported React component shape:
 * - Named PascalCase function declaration
 * - PascalCase variable initialized to function/arrow expression
 * - `forwardRef(...)` or `memo(...)` wrapper callback
 */
function isSupportedComponentShape(
  fn: SupportedFunctionNode,
  parent: Node | undefined,
): { supported: boolean; isAsync?: boolean; isForwardRef?: boolean; reason?: string } {
  const modifiers = (fn as { modifiers?: readonly { kind: SyntaxKind }[] }).modifiers;
  const isAsync = Boolean(modifiers?.some((m) => m.kind === SyntaxKind.AsyncKeyword));

  if (isAsync) {
    return {
      supported: false,
      isAsync: true,
      reason:
        "Async functions / React Server Components are not supported for compile-time prop DI.",
    };
  }

  if (tsIs.isFunctionDeclaration(fn)) {
    if (fn.name && isPascalCase(fn.name.text)) {
      return { supported: true };
    }
    return {
      supported: false,
      reason: `Function "${fn.name?.text ?? "<anonymous>"}" is not a PascalCase React component. Use useInject() in custom hooks.`,
    };
  }

  // Variable declaration: const Checkout = (...) => ...
  if (parent && tsIs.isVariableDeclaration(parent) && tsIs.isIdentifier(parent.name)) {
    if (isPascalCase(parent.name.text)) {
      return { supported: true };
    }
    return {
      supported: false,
      reason: `Function "${parent.name.text}" is not a PascalCase React component. Use useInject() in custom hooks.`,
    };
  }

  // forwardRef((props, ref) => ...) or memo((props) => ...)
  if (parent && tsIs.isCallExpression(parent)) {
    const calleeText = tsIs.isIdentifier(parent.expression)
      ? parent.expression.text
      : tsIs.isPropertyAccessExpression(parent.expression)
        ? parent.expression.name.text
        : "";
    if (calleeText === "forwardRef") {
      return { supported: true, isForwardRef: true };
    }
    if (calleeText === "memo") {
      return { supported: true };
    }
  }

  return {
    supported: false,
    reason:
      "Default-parameter inject() is only supported in named PascalCase components, forwardRef(), or memo().",
  };
}

function collectReferencedIdentifiers(node: Node): Set<string> {
  const refs = new Set<string>();
  walkAst(node, (n) => {
    if (tsIs.isIdentifier(n)) {
      refs.add(n.text);
    }
  });
  return refs;
}

function findBodyPrologueEnd(source: string, bodyStart: number): number {
  let pos = bodyStart;
  // Skip opening '{'
  if (source[pos] === "{") pos++;
  while (pos < source.length) {
    while (pos < source.length && /\s/.test(source[pos]!)) pos++;
    const quote = source[pos];
    if (quote === "'" || quote === '"') {
      const end = source.indexOf(quote, pos + 1);
      if (end !== -1) {
        const text = source.slice(pos + 1, end);
        if (text === "use strict" || text === "use no memo") {
          pos = end + 1;
          while (
            pos < source.length &&
            (source[pos] === ";" || source[pos] === " " || source[pos] === "\t")
          ) {
            pos++;
          }
          continue;
        }
      }
    }
    break;
  }
  return pos;
}

/**
 * Rewrites standalone `tokenOf<T>()` macro calls (Phase 4) into canonical
 * `createAutoToken("__di:v1:<projectId>:<hash>", "<Label>")` calls.
 */
export async function runTokenOfMacroPass(
  ctx: PropDIPassContext,
  callExpressions: readonly CallExpression[],
): Promise<void> {
  for (const call of callExpressions) {
    if (!(await isNamedHelperCall(ctx.checker, call.expression, "tokenOf", "@render-layer/di"))) {
      continue;
    }

    const typeArg = call.typeArguments?.[0];
    const start = getTokenStart(ctx.source, call);
    if (!typeArg) {
      ctx.diagnostics.push(
        createDiagnostic({
          code: "RL_TOKEN_OF_MISSING_TYPE",
          severity: "error",
          message: "tokenOf<T>() requires an explicit type argument.",
          filePath: ctx.filePath,
          start,
          length: call.end - start,
          hint: "Pass a named, non-generic class or interface: tokenOf<PaymentService>()",
          pass: "auto-token",
        }),
      );
      continue;
    }

    const type = await ctx.checker.getTypeFromTypeNode(typeArg);
    const resolved = await resolveAutoTokenType(ctx.checker, ctx.projectId, type);
    if (!resolved.ok || !resolved.canonicalId || !resolved.label) {
      ctx.diagnostics.push(
        createDiagnostic({
          code: "RL_AUTO_TOKEN_UNSUPPORTED_TYPE",
          severity: "error",
          message: resolved.reason ?? "Unsupported type for tokenOf<T>().",
          filePath: ctx.filePath,
          start,
          length: call.end - start,
          hint: 'Use createToken<T>("Label") for generic, union, primitive, or anonymous structural types.',
          pass: "auto-token",
        }),
      );
      continue;
    }

    const createAutoTokenAlias = ctx.imports.ensureNamedImport(
      "@render-layer/core",
      "createAutoToken",
      "__rl_createAutoToken",
    );
    const qualifierArg = call.arguments[0] ? `, ${getNodeText(ctx.source, call.arguments[0])}` : "";

    ctx.patches.push({
      kind: "replace",
      start,
      end: call.end,
      content: `${createAutoTokenAlias}("${resolved.canonicalId}", "${resolved.label}"${qualifierArg})`,
      owner: "auto-token",
    });
  }
}

/**
 * Rewrites component default-parameter `inject(token)` (Phase 3) and
 * `inject<T>()` (Phase 4) calls into hoisted optional container lookups.
 */
export async function runPropDIPass(
  ctx: PropDIPassContext,
  functions: ReadonlyArray<{ node: SupportedFunctionNode; parent: Node | undefined }>,
): Promise<void> {
  for (const { node: fn, parent } of functions) {
    const firstParam: ParameterDeclaration | undefined = fn.parameters[0];
    if (!firstParam || !tsIs.isObjectBindingPattern(firstParam.name)) continue;

    const pattern: ObjectBindingPattern = firstParam.name;
    const injected: InjectedParamInfo[] = [];

    for (const element of pattern.elements) {
      if (!element.initializer || !tsIs.isCallExpression(element.initializer)) continue;
      const call = element.initializer;
      const isInject = await isNamedHelperCall(
        ctx.checker,
        call.expression,
        "inject",
        "@render-layer/di",
      );
      if (!isInject) continue;

      const localName = element.name && tsIs.isIdentifier(element.name) ? element.name.text : "";
      const propName = element.propertyName
        ? tsIs.isIdentifier(element.propertyName)
          ? element.propertyName.text
          : localName
        : localName;

      // Explicit token: inject(PaymentServiceToken)
      if (call.arguments.length >= 1) {
        injected.push({
          element,
          propName,
          localName,
          call,
          tokenExpr: getNodeText(ctx.source, call.arguments[0]!),
        });
        continue;
      }

      // Automatic type token: inject<PaymentService>()
      const typeArg = call.typeArguments?.[0];
      if (!typeArg) {
        const callStart = getTokenStart(ctx.source, call);
        ctx.diagnostics.push(
          createDiagnostic({
            code: "RL_INJECT_MISSING_TOKEN",
            severity: "error",
            message: "inject() requires either an explicit token argument or a type argument.",
            filePath: ctx.filePath,
            start: callStart,
            length: call.end - callStart,
            hint: "Use inject(MyServiceToken) or inject<MyService>().",
            pass: "prop-di",
          }),
        );
        continue;
      }

      const type = await ctx.checker.getTypeFromTypeNode(typeArg);
      const resolved = await resolveAutoTokenType(ctx.checker, ctx.projectId, type);
      if (!resolved.ok || !resolved.canonicalId || !resolved.label) {
        const callStart = getTokenStart(ctx.source, call);
        ctx.diagnostics.push(
          createDiagnostic({
            code: "RL_AUTO_TOKEN_UNSUPPORTED_TYPE",
            severity: "error",
            message: resolved.reason ?? "Unsupported type for inject<T>().",
            filePath: ctx.filePath,
            start: callStart,
            length: call.end - callStart,
            hint: 'Use createToken<T>("Label") and pass it to inject(token).',
            pass: "auto-token",
          }),
        );
        continue;
      }

      const createAutoTokenAlias = ctx.imports.ensureNamedImport(
        "@render-layer/core",
        "createAutoToken",
        "__rl_createAutoToken",
      );
      injected.push({
        element,
        propName,
        localName,
        call,
        tokenExpr: `${createAutoTokenAlias}("${resolved.canonicalId}", "${resolved.label}")`,
      });
    }

    if (injected.length === 0) continue;

    // Validate supported component shape
    const shape = isSupportedComponentShape(fn, parent);
    if (!shape.supported) {
      const firstInject = injected[0]!;
      const start = getTokenStart(ctx.source, firstInject.call);
      ctx.diagnostics.push(
        createDiagnostic({
          code: shape.isAsync ? "RL_DI_ASYNC_COMPONENT" : "RL_DI_UNSUPPORTED_SHAPE",
          severity: "error",
          message: shape.reason ?? "Unsupported function shape for prop DI.",
          filePath: ctx.filePath,
          start,
          length: firstInject.call.end - start,
          pass: "prop-di",
        }),
      );
      continue;
    }

    // Parameter-scope TDZ & var-collision guard
    if (fn.body && tsIs.isBlock(fn.body)) {
      const bodyBindings = collectTopLevelBodyBindings(fn.body.statements);
      const injectedSet = new Set(injected.map((i) => i.element));
      let hasScopeError = false;

      for (const el of pattern.elements) {
        const boundName = el.name && tsIs.isIdentifier(el.name) ? el.name.text : undefined;
        if (boundName && bodyBindings.vars.has(boundName)) {
          ctx.diagnostics.push(
            createDiagnostic({
              code: "RL_DI_VAR_COLLISION",
              severity: "error",
              message: `Prop "${boundName}" collides with a \`var\` declaration in the component body; hoisting destructuring would cause a SyntaxError.`,
              filePath: ctx.filePath,
              start: getTokenStart(ctx.source, el),
              length: el.end - getTokenStart(ctx.source, el),
              hint: "Rename the local `var` or use `useInject()` instead.",
              pass: "prop-di",
            }),
          );
          hasScopeError = true;
          break;
        }

        if (!injectedSet.has(el) && el.initializer) {
          const refs = collectReferencedIdentifiers(el.initializer);
          for (const ref of refs) {
            if (bodyBindings.lexical.has(ref)) {
              ctx.diagnostics.push(
                createDiagnostic({
                  code: "RL_DI_TDZ_SHADOW",
                  severity: "error",
                  message: `Default value for prop "${boundName ?? "?"}" references "${ref}", which is shadowed by a body declaration. Moving destructuring into the body would cause a TDZ ReferenceError.`,
                  filePath: ctx.filePath,
                  start: getTokenStart(ctx.source, el.initializer),
                  length: el.initializer.end - getTokenStart(ctx.source, el.initializer),
                  hint: "Rename the local variable in the component body or use `useInject()`.",
                  pass: "prop-di",
                }),
              );
              hasScopeError = true;
              break;
            }
          }
          if (hasScopeError) break;
        }
      }

      if (hasScopeError) continue;
    }

    const useContainerAlias = ctx.imports.ensureNamedImport(
      "@render-layer/react/di",
      "useDIContainerOptional",
      "__rl_useDIContainerOptional",
    );
    const useProviderNameAlias = ctx.imports.ensureNamedImport(
      "@render-layer/react/di",
      "useDIProviderNameOptional",
      "__rl_useDIProviderNameOptional",
    );
    const resolveHelperAlias = ctx.imports.ensureNamedImport(
      "@render-layer/di",
      "resolveFromOptionalContainer",
      "__rl_resolve",
    );

    const propsParamName = "__rl_props";
    const containerVar = "__rl_container";
    const providerNameVar = "__rl_providerName";

    // Rebuild destructuring lines with injected defaults rewritten
    const injectedByEl = new Map(injected.map((i) => [i.element, i]));
    const destructuringEntries: string[] = [];
    for (const el of pattern.elements) {
      const info = injectedByEl.get(el);
      if (info) {
        const keyPart = el.propertyName ? `${getNodeText(ctx.source, el.propertyName)}: ` : "";
        const nameText = el.name ? getNodeText(ctx.source, el.name) : "";
        destructuringEntries.push(
          `${keyPart}${nameText} = ${resolveHelperAlias}(${containerVar}, ${info.tokenExpr}, ${providerNameVar})`,
        );
      } else {
        destructuringEntries.push(getNodeText(ctx.source, el));
      }
    }

    // Replace parameter object binding pattern with `__rl_props` (preserving type annotation)
    const patternStart = getTokenStart(ctx.source, pattern);
    ctx.patches.push({
      kind: "replace",
      start: patternStart,
      end: pattern.end,
      content: propsParamName,
      owner: "prop-di",
    });

    const hoistedStatements = [
      `const ${containerVar} = ${useContainerAlias}();`,
      `const ${providerNameVar} = ${useProviderNameAlias}();`,
      `const { ${destructuringEntries.join(", ")} } = ${propsParamName};`,
    ].join("\n  ");

    if (fn.body && tsIs.isBlock(fn.body)) {
      const insertAt = findBodyPrologueEnd(ctx.source, getTokenStart(ctx.source, fn.body));
      ctx.patches.push({
        kind: "insert-after",
        at: insertAt,
        content: `\n  ${hoistedStatements}\n`,
        owner: "prop-di",
        order: 10,
      });
    } else if (fn.body && tsIs.isArrowFunction(fn)) {
      // Promote concise arrow function body to block body
      const bodyStart = getTokenStart(ctx.source, fn.body);
      const bodyText = getNodeText(ctx.source, fn.body);
      ctx.patches.push({
        kind: "replace",
        start: bodyStart,
        end: fn.body.end,
        content: `{\n  ${hoistedStatements}\n  return (${bodyText});\n}`,
        owner: "prop-di",
      });
    }
  }
}
