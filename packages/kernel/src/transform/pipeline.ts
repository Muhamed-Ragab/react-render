import path from "node:path";
import type {
  ArrowFunction,
  CallExpression,
  FunctionDeclaration,
  FunctionExpression,
  JsxElement,
  JsxSelfClosingElement,
  Node,
  SourceFile,
} from "typescript/ast";
import * as tsIs from "typescript/ast/is";
import type { CompilerConfig } from "@render-layer/rules";
import { fastHash } from "../cache/index.js";
import type { KernelDiagnostic } from "../diagnostics/index.js";
import {
  normalizePosixPath,
  type ProjectContext,
  type ProjectManager,
} from "../project/manager.js";
import { collectIdentifiers, collectImportSpecifiers } from "./ast-utils.js";
import { ImportManager } from "./import-manager.js";
import { applyPatches, type SourcePatch } from "./patch-planner.js";
import { runBrandedRenderPass } from "./passes/branded-render.js";
import { runCustomRulesPass } from "./passes/custom-rules.js";
import { runPropDIPass, runTokenOfMacroPass } from "./passes/prop-di.js";

export interface TransformFileOptions {
  readonly filePath: string;
  readonly source: string;
  readonly projectManager: ProjectManager;
  readonly projectContext: ProjectContext;
  readonly config?: CompilerConfig;
  readonly sourceMap?: boolean;
  readonly enableBrandedRender?: boolean;
  readonly enablePropDI?: boolean;
  readonly enableRules?: boolean;
}

export interface TransformFileResult {
  readonly code: string;
  readonly map: ReturnType<typeof applyPatches>["map"];
  readonly changed: boolean;
  readonly diagnostics: KernelDiagnostic[];
  readonly dependencies: ReadonlySet<string>;
  readonly snapshotGeneration: number;
}

interface CollectedCandidates {
  readonly jsxChildExpressions: Node[];
  readonly jsxElements: Array<JsxElement | JsxSelfClosingElement>;
  readonly callExpressions: CallExpression[];
  readonly functions: Array<{
    node: FunctionDeclaration | FunctionExpression | ArrowFunction;
    parent: Node | undefined;
  }>;
}

function isJsxChildPosition(parent: Node | undefined): boolean {
  if (!parent) return false;
  return tsIs.isJsxElement(parent) || tsIs.isJsxFragment(parent);
}

/**
 * Single coordinated AST traversal per transformed file collecting candidates
 * across all enabled passes.
 */
function collectCandidates(sourceFile: SourceFile): CollectedCandidates {
  const jsxChildExpressions: Node[] = [];
  const jsxElements: Array<JsxElement | JsxSelfClosingElement> = [];
  const callExpressions: CallExpression[] = [];
  const functions: Array<{
    node: FunctionDeclaration | FunctionExpression | ArrowFunction;
    parent: Node | undefined;
  }> = [];

  const visit = (node: Node, parent: Node | undefined): void => {
    if (tsIs.isJsxExpression(node) && isJsxChildPosition(parent)) {
      jsxChildExpressions.push(node);
    } else if (tsIs.isJsxElement(node) || tsIs.isJsxSelfClosingElement(node)) {
      jsxElements.push(node);
    } else if (tsIs.isCallExpression(node)) {
      callExpressions.push(node);
    } else if (
      tsIs.isFunctionDeclaration(node) ||
      tsIs.isFunctionExpression(node) ||
      tsIs.isArrowFunction(node)
    ) {
      functions.push({ node, parent });
    }

    node.forEachChild((child) => {
      visit(child, node);
    });
  };

  visit(sourceFile, undefined);

  return { jsxChildExpressions, jsxElements, callExpressions, functions };
}

function resolveDependencyPath(containingFile: string, specifier: string): string | null {
  if (!specifier.startsWith(".") && !specifier.startsWith("/")) return null;
  const dir = path.dirname(containingFile);
  return normalizePosixPath(path.resolve(dir, specifier));
}

/**
 * Runs the full compile pipeline for one TS/TSX source file using a single
 * ref-counted TypeScript 7.1 snapshot lease and one coordinated AST traversal.
 */
export async function transformFile(options: TransformFileOptions): Promise<TransformFileResult> {
  const normalizedPath = normalizePosixPath(options.filePath);
  const config = options.config ?? {};
  const { lease, sourceFile } = await options.projectManager.acquireMatchingLease(
    options.projectContext,
    normalizedPath,
    options.source,
  );

  try {
    if (!sourceFile) {
      return {
        code: options.source,
        map: null,
        changed: false,
        diagnostics: [],
        dependencies: new Set(),
        snapshotGeneration: lease.generation,
      };
    }

    const checker = lease.project.checker;
    const candidates = collectCandidates(sourceFile);
    const existingIdentifiers = collectIdentifiers(sourceFile);
    const imports = new ImportManager(options.source, existingIdentifiers);
    const patches: SourcePatch[] = [];
    const diagnostics: KernelDiagnostic[] = [];

    // Resolve reverse dependencies for semantic HMR invalidation
    const deps = new Set<string>();
    for (const spec of collectImportSpecifiers(sourceFile)) {
      const resolved = resolveDependencyPath(normalizedPath, spec);
      if (resolved) {
        deps.add(resolved);
        // Also track common TS extension variants when specifier omits extension
        if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(resolved)) {
          deps.add(`${resolved}.ts`);
          deps.add(`${resolved}.tsx`);
          deps.add(`${resolved}/index.ts`);
          deps.add(`${resolved}/index.tsx`);
        }
      }
    }

    if (options.enableBrandedRender !== false && candidates.jsxChildExpressions.length > 0) {
      await runBrandedRenderPass(
        {
          checker,
          source: options.source,
          filePath: normalizedPath,
          imports,
          config,
          patches,
          diagnostics,
        },
        candidates.jsxChildExpressions,
      );
    }

    if (options.enablePropDI !== false) {
      await runTokenOfMacroPass(
        {
          checker,
          projectId: options.projectContext.projectId,
          source: options.source,
          filePath: normalizedPath,
          imports,
          patches,
          diagnostics,
        },
        candidates.callExpressions,
      );

      await runPropDIPass(
        {
          checker,
          projectId: options.projectContext.projectId,
          source: options.source,
          filePath: normalizedPath,
          imports,
          patches,
          diagnostics,
        },
        candidates.functions,
      );
    }

    if (options.enableRules !== false && (config.rules?.length ?? 0) > 0) {
      await runCustomRulesPass(
        {
          checker,
          source: options.source,
          filePath: normalizedPath,
          imports,
          config,
          patches,
        },
        candidates,
      );
    }

    // Add generated imports strictly after directive prologue
    patches.push(...imports.toPatches());

    const result = applyPatches(options.source, normalizedPath, patches, {
      sourceMap: options.sourceMap !== false,
    });
    const allDiagnostics = [...diagnostics, ...result.diagnostics];

    // Replace reverse dependency edges to avoid stale graph leaks
    options.projectContext.reverseDependencies.setDependencies(normalizedPath, deps);
    options.projectContext.transformCache.set(normalizedPath, {
      sourceHash: fastHash(options.source),
      snapshotGeneration: lease.generation,
      code: result.code,
      map: result.map,
      dependencies: deps,
    });

    return {
      code: result.code,
      map: result.map,
      changed: result.changed,
      diagnostics: allDiagnostics,
      dependencies: deps,
      snapshotGeneration: lease.generation,
    };
  } finally {
    await lease.release();
  }
}
