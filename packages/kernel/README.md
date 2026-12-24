# `@render-layer/kernel`

Core TypeScript 7.1 (`typescript/async`) compiler engine powering React Render Layer.

## Architecture

- **`ProjectManager`** (`src/project/manager.ts`) — maintains one long-lived TypeScript `API` client and one single-flight, ref-counted `ProjectContext` per normalized `tsconfig` path, coalescing file notifications and in-memory overlays.
- **`ReverseDependencyGraph` & `fastHash()`** (`src/cache/index.ts`) — tracks reverse dependency edges for semantic HMR invalidation.
- **Transform Pipeline** (`src/transform/pipeline.ts`) — runs a single coordinated AST traversal per file and executes enabled passes:
  - `passes/branded-render.ts` — auto-renders branded values in JSX child position (respecting `raw()` and `/* @render-ignore */`).
  - `passes/prop-di.ts` — compiles `inject()` default parameters and `tokenOf` macros into runtime DI resolution.
  - `passes/custom-rules.ts` — applies user-defined rules from `@render-layer/rules`, guarded against self-recursion.
- **`ImportManager`** (`src/transform/import-manager.ts`) — inserts collision-free generated imports after directive prologues (`"use client"`, `"use server"`, etc.).
- **Semantic Analysis** (`src/analysis/semantic.ts`) — resolves origin symbols, package provenance, and branded types via the TypeScript checker.
