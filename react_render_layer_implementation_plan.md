# React Render Layer & Compile-Time DI
## Revised Architecture and Implementation Plan (v2)

> Status: Revised architecture (incorporating pre-Phase 0 technical review fixes)  
> Scope: TypeScript + React compiler plugin, branded-value rendering, compile-time prop DI, and an optional typed rules engine  
> Initial bundler target: Vite  
> Package manager: pnpm  
> Build system: Turborepo  
> Compiler foundation: TypeScript 7.1 `typescript/async` API + snapshots/Programs + `typescript/ast` + `MagicString` + `unplugin`

---

## 0. Executive Summary

Build a TypeScript-aware React transformation platform with three capabilities:

1. **Branded-value rendering:** Automatically render branded values in JSX children through registered renderers.
2. **Default-prop dependency injection:** Allow a React component to declare an injectable prop using `inject(token)` (and later `inject<T>()`), then resolve it through a React DI context when the caller does not provide that prop.
3. **Custom compiler rules:** Allow explicitly configured, typed AST matchers and transformations.

The implementation shares one TypeScript 7.1 project service and one transformation pipeline. It does not claim that the compiler type-checks or walks an entire project only once: the Program/snapshot API incrementally maintains project state, while the plugin requests semantic information and performs one coordinated AST traversal per transformed source file.

### Recommended Release Strategy

Do not ship all three capabilities in one monolithic first release:

- **MVP (Phases 0–2):** Compiler kernel, Vite integration, single-flight snapshot coordination, branded JSX rendering, diagnostics, source maps, and semantic HMR invalidation.
- **Next release (Phases 3–4):** Prop DI with explicit `createToken()` first, followed by automatic tokens via `inject<T>()` + `tokenOf<T>()` for a constrained set of named, non-generic class/interface types.
- **Later / experimental (Phases 5–6):** Custom rules, constructor metadata generation, additional bundlers, and framework-specific SSR integrations.

---

## 1. Goals, Non-Goals, and Design Principles

### 1.1 Goals

- Transform TypeScript and TSX using the TypeScript 7.1 type checker.
- Keep compiler dependencies out of browser runtime bundles.
- Use one incremental TypeScript 7.1 Program/snapshot API per TypeScript project/configuration, shared by all enabled passes.
- Preserve source maps and provide actionable diagnostics.
- Make transformations deterministic and reproducible between development and production builds.
- Preserve React Rules of Hooks, React Fast Refresh, and React Compiler (React 19) compatibility.
- Support request-scoped DI containers for conventional React SSR.
- Make every transformation inspectable and individually configurable.
- Fail safely: ambiguous types, unsupported syntax, and conflicting patches are diagnosed rather than guessed.

### 1.2 Non-Goals for 1.0

- Replacing TypeScript's normal type-checking or emit pipeline.
- Supporting arbitrary JavaScript files for type-driven transformations.
- Injecting dependencies into React Server Components or async Server Components.
- Automatically inferring arbitrary structural, generic, union, or intersection DI tokens.
- Automatically deriving every class constructor dependency from erased TypeScript types.
- Acting as a security boundary or enforcing data authorization.
- Supporting every bundler and framework before the Vite integration is stable.
- Rewriting arbitrary exported components or hook calls without explicit transformation contracts.

### 1.3 Design Principles

1. **Type information is authoritative.** Never infer a type-driven match from identifier names or regex alone.
2. **Runtime behavior stays explicit.** Compiler transformations may remove boilerplate, but must not hide service lifetimes, authorization, or network behavior.
3. **React rules remain inviolable.** Generated hooks must run unconditionally at the top level of a supported component or custom hook.
4. **No implicit global state on the server.** Request-scoped state must be created per request.
5. **Conservative transformation beats clever transformation.** Unsupported cases produce diagnostics and remain unchanged.
6. **Every transform is testable in isolation.** Each pass returns source-coordinate patches and diagnostics; it does not mutate code directly.
7. **Performance claims are measured.** Establish benchmark baselines before promising fixed HMR latency or bundle-size budgets.

---

## 2. Package and Repository Architecture

### 2.1 Proposed Monorepo

```text
react-render-layer/
├── packages/
│   ├── kernel/             # @render-layer/kernel
│   │   ├── project/        # TS 7.1 config parsing + single-flight snapshot/program manager
│   │   ├── analysis/       # symbol/type/token resolution
│   │   ├── transform/      # pass pipeline + patch planner
│   │   ├── diagnostics/    # diagnostic model + code frames
│   │   └── cache/          # transform and reverse dependency graph cache
│   ├── core/               # @render-layer/core
│   │   ├── brand.ts        # Branded<T, K>, Unbrand<T>, RenderBrandMap, raw()
│   │   └── tokens.ts       # shared token types / createToken()
│   ├── di/                 # @render-layer/di
│   │   ├── container.ts    # registrations, resolution, scopes
│   │   ├── errors.ts       # missing, circular, disposed, scope errors
│   │   ├── macros.ts       # inject(), tokenOf() runtime stubs (throw if uncompiled)
│   │   └── lifecycle.ts    # disposal hooks and child containers
│   ├── react/              # @render-layer/react
│   │   ├── render/         # RenderProvider, AutoRender, SafeTime
│   │   └── di/             # DIProvider, useDIContainerOptional, useInject
│   ├── rules/              # @render-layer/rules
│   │   ├── config.ts       # typed rule configuration
│   │   ├── matchers/       # AST and symbol-aware matchers
│   │   └── actions/        # narrow, documented actions
│   └── unplugin/           # @render-layer/unplugin
│       ├── vite.ts
│       ├── rollup.ts
│       ├── webpack.ts      # after Vite/Rollup validation
│       ├── rspack.ts       # after compatibility validation
│       └── esbuild.ts      # separate watch/invalidation adapter
├── examples/
│   ├── vite-spa/
│   ├── vite-ssr/
│   └── next-webpack/       # optional compatibility fixture; not an RSC promise
├── tests/
│   ├── fixtures/
│   ├── compiler/
│   ├── runtime/
│   └── integration/
├── pnpm-workspace.yaml
├── turbo.json
└── package.json
```

### 2.2 Package Responsibilities & Boundaries

| Package | Runtime Dependency | Responsibility | Must Not Contain |
|---|---|---|---|
| `kernel` | TypeScript 7.1, MagicString | Project service, semantic analysis, transforms, diagnostics | React runtime code |
| `core` | None | Brand types, `raw()` escape hatch, typed token primitives | Compiler API or React |
| `di` | None | Container, token registry, scopes, resolution, uncompiled stubs | React hooks or compiler API |
| `react` | React peer dependency | Render context, React DI context bridge, `useInject`, `SafeTime` | TypeScript compiler API |
| `rules` | TypeScript types at build time | Typed rule definitions and matcher/action contracts | Runtime application logic |
| `unplugin` | `unplugin`, kernel | Bundler lifecycle adapters and config loading | React runtime code |

* `core`, `di`, and `react` are runtime packages and must never import `typescript`, `magic-string`, or `unplugin` directly or transitively (enforced by automated package-boundary tests).
* Publish per-entry-point bundle measurements and tree-shaking results rather than unverified fixed size promises.

---

## 3. TypeScript 7.1 Compiler Kernel

The kernel targets the **stable TypeScript 7.1 public API**, not legacy `ts.LanguageService` or `ts.createProgram()`.

### 3.1 Supported TypeScript API Contract

Use only public package exports from `typescript@7.1.x`:

```ts
import { API } from "typescript/async";
import {
  createFileSystemLayer,
  createFileSystemFromSnapshot,
} from "typescript/fs";
import type { Node, SourceFile } from "typescript/ast";
import { SyntaxKind } from "typescript/ast";
import * as tsIs from "typescript/ast/is";
```

* Use `typescript/async` as the primary backend behind a small internal compiler adapter.
* Do not use `import * as ts from "typescript"`, `ts.LanguageService`, `ts.createProgram()`, or `program.getTypeChecker()`.
* TypeScript 7.1 AST nodes are immutable; never mutate parsed nodes.
* Treat disposable API, snapshot, program, resolver, and source-file lease resources as strict correctness requirements using explicit reference counting and `Symbol.asyncDispose` / `Symbol.dispose`.

### 3.2 Project Registry & Single-Flight Snapshot Coordinator

Maintain one long-lived `API` client per plugin instance and one `ProjectContext` per normalized `tsconfig` path:

```ts
interface SnapshotLease {
  readonly snapshot: SnapshotHandle;
  readonly generation: number;
  refCount: number;
  disposed: boolean;
}

interface ProjectContext {
  readonly configPath: string;
  readonly projectRoot: string;
  readonly projectId: string;
  readonly programId: string;
  readonly configFingerprint: string;
  activeLease: SnapshotLease;
  pendingNotifications: Map<string, FileNotification>;
  pendingOverlays: Map<string, string>;
  inFlightUpdate: Promise<SnapshotLease> | null;
  readonly reverseDependencies: Map<string, Set<string>>;
  readonly transformCache: Map<string, TransformCacheEntry>;
}
```

**Single-Flight Snapshot Coordination (Critical for Vite concurrency):**
Vite invokes `transform()` concurrently for dozens of modules on cold start or branch switches. To prevent snapshot thrashing and race conditions:

1. Queue incoming `fileNotifications` and `pendingOverlays` on the `ProjectContext`.
2. When a `transform()` request needs a fresh snapshot, coalesce all queued notifications/overlays into a **single in-flight `snapshot.update()`** promise (`inFlightUpdate`).
3. Increment `lease.refCount` when a transform acquires a snapshot lease and decrement it in a `finally` block. Dispose superseded snapshots only when `refCount === 0`.
4. **Source-Text Divergence Guard:** Before computing `MagicString` offsets against `sourceFile`, compare a fast hash of the incoming bundler `source` against `sourceFile.text`. If an earlier plugin modified `source`, push an in-memory `createFileSystemLayer` overlay for that file and re-acquire the snapshot so AST offsets always match the exact text being patched.

### 3.3 Config Loading & Program Creation

Parse `tsconfig.json` explicitly via `api.parseConfigFile(configPath)` and preserve the user's parsed compiler options without overriding `strict`, `jsx`, `moduleResolution`, or `rootDir`:

```ts
const parsed = await api.parseConfigFile(configPath);
const snapshot = await api.createSnapshot({
  createPrograms: [
    {
      rootFiles: parsed.fileNames,
      compilerOptions: parsed.options,
    },
  ],
});
const programId = snapshot.operation.createdPrograms[0].id;
```

* Treat each referenced `tsconfig` as its own configuration boundary. v1 may require referenced projects to have up-to-date `.d.ts` outputs and should diagnose missing or stale declaration outputs.
* Do not enable TypeScript 7.1 content mappers or `--runExternalCode` automatically.

### 3.4 Batched Semantic Access

Obtain the checker via `program.getProject().checker`. Because async checker calls cross the TypeScript API boundary:

1. Traverse the Program-owned `SourceFile` synchronously to collect candidate nodes.
2. Batch and deduplicate semantic queries per `(snapshotGeneration, filePath, nodeSpan, queryKind)` with bounded concurrency.
3. Convert checker results into lightweight kernel-owned `TypeFacts` and `SymbolFacts` records before running pass logic.
4. Never parse a detached standalone `SourceFile` via `api.createSourceFile()` for semantic queries.

### 3.5 Transform Lifecycle & HMR Invalidation

1. Normalize file ID, strip query suffixes, and pre-filter out `node_modules`, `.d.ts`, and virtual modules.
2. Acquire a ref-counted `SnapshotLease` via the single-flight coordinator (verifying `sourceFile.text === incoming source`).
3. Run one coordinated AST traversal per transformed file to collect candidates across all enabled passes.
4. Resolve batched semantic facts, collect patches/diagnostics, validate non-overlapping patch ranges, and apply edits via `MagicString` with source maps.
5. Return patched TS/TSX to the bundler's downstream TS/JSX pipeline (never transpile TS/JSX in this plugin).

**Semantic HMR Invalidation:**
* Record type-only imports, referenced type declarations, and resolved symbols in `reverseDependencies` (`changedFile -> affected TSX files`).
* On `watchChange(id)` / Vite `handleHotUpdate`, submit `fileNotifications` to the snapshot coordinator and invalidate all affected downstream TSX modules in Vite's module graph.
* Replace reverse dependency edges after each successful transform to prevent stale graph leaks.

---

## 4. Transformation Pipeline & Patch Planner

### 4.1 Transform Context & Patch Model

```ts
export type SourcePatch =
  | { kind: "replace"; start: number; end: number; content: string; owner: string }
  | { kind: "insert-before"; at: number; content: string; owner: string; order: number }
  | { kind: "insert-after"; at: number; content: string; owner: string; order: number };
```

* All positions refer to the original source text.
* Unrelated overlapping replacement ranges are treated as an internal compiler conflict (failing the transform in development with a diagnostic).
* Multiple insertions at the same offset are ordered deterministically by pass priority and registration order.

### 4.2 Import Manager & Directive Preservation

* Allocate collision-free local aliases (e.g., `__rl_AutoRender`) against the file's existing identifiers.
* Distinguish value imports from `import type` declarations.
* Insert generated imports **after** file-level directive prologues (`'use client'`, `'use server'`), hashbangs, and BOMs.
* Insert generated function-body statements **after** function-level directive prologues.
* Never auto-add `'use client'` to user source.

---

## 5. Branded-Type Auto-Rendering

### 5.1 Public Type Contract (`@render-layer/core`)

Use a `unique symbol` brand and strip it cleanly in `raw()` so `raw(value)` does not carry conflicting brand symbols in unions:

```ts
export declare const renderBrand: unique symbol;

export interface RenderBrandMap {
  Currency: number;
  Percentage: number;
  ISODate: string;
}

export type BrandName = keyof RenderBrandMap;

export type Branded<T, K extends BrandName> = T & {
  readonly [renderBrand]: K;
};

export type Unbrand<T> = T extends { readonly [renderBrand]: BrandName }
  ? Omit<T, typeof renderBrand>
  : T;

export function raw<T>(value: T): Unbrand<T> {
  return value as Unbrand<T>;
}

export function brandAs<K extends BrandName>(
  value: RenderBrandMap[K],
): Branded<RenderBrandMap[K], K> {
  return value as Branded<RenderBrandMap[K], K>;
}
```

### 5.2 AST Detection & Conditional Branch Descent

Visit **JSX child expressions only**—never JSX attributes or spreads.

1. **Escape hatches:** Skip expressions wrapped in the symbol-verified `raw()` helper or preceded by `/* @render-ignore */` in the same JSX child list.
2. **Conditional & Logical Branch Descent (Critical React Idiom Fix):**
   - For `cond && expr` (`BinaryExpression` with `&&`), do **not** evaluate the whole expression as `false | Branded<...>`. Instead, descend into the right-hand `expr` and transform it directly if branded: `{showTotal && <__AutoRender brand="Currency" value={order.total} />}`.
   - For `cond ? a : b` (`ConditionalExpression`), descend into `a` and `b` independently so `{showTotal ? order.total : null}` compiles to `{showTotal ? <__AutoRender brand="Currency" value={order.total} /> : null}` and `{isDebug ? raw(order.total) : order.total}` preserves `raw()` on the true branch while formatting the false branch.
3. **Union resolution:** Strip `null` and `undefined`. Transform only when all remaining union branches share **one identical brand**. Skip mixed unions (`Currency | number`, `Currency | Percentage`), `any`, `unknown`, and `never` with a configurable diagnostic.
4. **Arrays:** Arrays of branded primitives (`Branded<T, K>[]`) are explicitly **not** auto-transformed in v1; developers render them via `.map()` where each mapped JSX child is transformed normally.
5. **Template literals:** Emit a configurable warning when a branded value is interpolated inside a JSX template literal (`` {`Total: ${price}`} ``).

### 5.3 Runtime `RenderProvider`, `__AutoRender`, & `SafeTime` (`@render-layer/react`)

* **`fallbackEmpty` default:** Default `fallbackEmpty` to `null` (preserving standard React rendering semantics so conditional `null` never unexpectedly renders a dash). Teams can opt into `fallbackEmpty="—"` at the `<RenderProvider>` or per-brand renderer level.
* **Parent/child merging:** Nested `<RenderProvider>` instances merge with parent renderers and update reactively.
* **DevTools `displayName`:** Because a single React function component cannot hold multiple static `displayName`s, `__AutoRender` exposes `displayName = "AutoRender"` with `brand` visible in props (or optionally uses a tiny dev-only cached wrapper map per brand name).
* **`SafeTime` hydration safety:** Renders semantic `<time dateTime="...">` markup using an explicit `timeZone` (or deterministic UTC default) so server and initial client markup always match. Client-local timezone formatting is opt-in post-hydration only.

---

## 6. Compile-Time Default-Parameter DI

### 6.1 Intended API & Hook Boundary

* **React Components:** Use default-parameter injection (`payments = inject(PaymentServiceToken)` in Phase 3, and `payments = inject<PaymentService>()` in Phase 4).
* **Custom Hooks:** Because custom hooks rarely place options in parameter 0 (e.g., `useOrder(id, opts)`), v1 does **not** use default-parameter injection for custom hooks; instead, `@render-layer/react/di` exports an explicit `useInject(token)` hook.

```tsx
interface CheckoutProps {
  orderId: string;
  payments?: PaymentService;
}

export function Checkout({
  orderId,
  payments = inject(PaymentServiceToken),
}: CheckoutProps) {
  return <button onClick={() => payments.charge(50)}>Pay {orderId}</button>;
}
```

### 6.2 Optional Container Lookup & Uncompiled Stub

* The compiler hoists `const __rlContainer = __useDIContainerOptional();` unconditionally to the top of the component body (after any directive prologue) and moves the destructuring into `const { ... } = __rlProps;`.
* If the caller supplies `payments` (including in unit tests without `<DIProvider>`), `__resolve()` never runs. If `payments` is `undefined` and no container exists, `__resolve()` throws a descriptive missing-provider error.
* `null` is a supplied value and does not trigger the default initializer (preserving standard JS semantics).
* **Uncompiled Runtime Stub:** The runtime `inject()` function exported by `@render-layer/di` throws a clear error explaining that the compiler plugin did not transform the file (catching unconfigured test runners immediately).

### 6.3 Parameter-Scope TDZ & Shadowing Guard

Moving destructuring from the parameter list into the function body changes JavaScript lexical scoping:

* If a non-DI parameter default references an outer identifier (`{ count = defaultCount, payments = inject(...) }`) that is shadowed by a `const`/`let`/`class` declaration in the component body, moving it into the body causes a Temporal Dead Zone `ReferenceError`.
* If the body redeclares a prop identifier with `var`, `const { ... } = __rlProps` causes a `SyntaxError`.
* **Required compiler check:** Scan top-level body bindings before rewriting. If any parameter default references a body-shadowed identifier or a prop name collides with a body `var`, emit a clear build diagnostic and skip transformation rather than emitting broken JS.

### 6.4 Supported Component Shapes

* **Supported:** Named function components, PascalCase arrow/function expressions (promoting concise arrows to block bodies), `forwardRef` callbacks (preserving the second `ref` parameter), and `memo` wrappers around supported functions.
* **Rejected with diagnostic:** Class components, async Server Components, RSC modules, plain utility functions, and aliased/shadowed `inject` calls that do not resolve to `@render-layer/di`.

### 6.5 Token Strategy: Explicit First, `tokenOf<T>()` Macro Second

* **Phase 3 (Explicit Tokens):** `createToken<PaymentService>("PaymentService")`. Because the token is already a runtime value, Phase 3 only needs symbol-verified import resolution—no heavy cross-process type serialization.
* **Phase 4 (Constrained Automatic Tokens):** Support named, non-generic classes and interfaces via `inject<PaymentService>()` **paired with an explicit `tokenOf<PaymentService>()` compile-time macro** for registration:
  ```ts
  container.bind(tokenOf<PaymentService>(), { useClass: StripePaymentService });
  ```
  Using `tokenOf<T>()` avoids brittle method-call rewriting on `container.bind()` and composes cleanly inside helper functions.
* **Canonical Identity & Monorepo Boundaries:**
  - Format: `__di:v1:<projectId>:<stable-hash>` (with readable symbol/file metadata retained only in dev diagnostics).
  - Restrict Phase 4 automatic tokens to same-project declarations, or derive cross-package identity from `(packageName, packageSubpathWithoutExtension, symbolName)` so client (`apps/web`) and server (`apps/server`) builds never diverge on relative paths or `src/` vs `dist/*.d.ts`.
  - Reject generic instantiations, anonymous structural types, primitives, and unions with a diagnostic hinting to use `createToken()`.

### 6.6 Container Scopes, `transient` Guard, & SSR Isolation

* **Scopes:** `singleton` (per container), `scoped` (per child/request scope), and `transient` (new instance per resolution).
* **`transient` in React Render Guard:** Resolving a `transient` binding inside a React component render creates a new instance on every re-render, leaking state/listeners and breaking memoization. Emit a dev warning (or configurable error) when `__resolve()` resolves a `transient` binding during React render, and document that React-injected services should be `singleton` or `scoped`.
* **SSR Request Isolation:** Never store request containers in module-level singletons. Create one container per incoming request and pass it to `<DIProvider container={reqContainer}>`. Dispose scoped instances when the request completes.
* **Constructor DI:** Defer automatic constructor metadata to a later experimental pass; use explicit `useFactory: (scope) => new Service(scope.resolve(...))` in v1.

---

## 7. Custom Rules Engine (Experimental — Phase 5)

* Typed `defineCompilerConfig({ rules: [...] })` with POSIX-normalized `files` regex filters (rejecting stateful `g`/`y` flags) and symbol-verified `fromPackage` matching via the TS 7.1 checker.
* Narrow, documented actions only: `replaceJsxChild`, `wrapExpression`, `wrapJsxComponent`, and `wrapCallResult`.
* **Security note:** UI rules (such as masking emails) are presentation-only and never constitute access control; sensitive data must be redacted before reaching the browser.

---

## 8. Diagnostics, Inspector, & Developer Experience

* Every diagnostic includes `code`, `severity`, `message`, `filePath`, `start`/`length`, `hint`, and `pass`.
* Integrate with `vite-plugin-inspect` in development to show original vs. transformed source, source maps, matched rules, resolved brands/tokens, and semantic HMR dependency edges.
* Runtime DI errors include the readable token label, qualifier, nearest `<DIProvider>` debug name, and full cycle chain (`A -> B -> C -> A`) for circular dependencies.

---

## 9. Testing & Verification Strategy

| Test Layer | Tooling | Key Verification Targets |
|---|---|---|
| **Compiler Unit Tests** | Vitest + in-memory TS 7.1 projects | Single-flight snapshot coalescing, `sourceFile.text` divergence guard, snapshot disposal, conditional/logical JSX branch descent (`&&`, `?:`), `raw()` stripping, parameter-scope TDZ guard, `'use client'` preservation, `tokenOf<T>()` cross-build parity. |
| **React Rules & React Compiler** | ESLint `react-hooks` + React Compiler (React 19) | Verify generated `__useDIContainerOptional()`, hoisted destructuring, and `<__AutoRender />` pass hook-order linting and do not opt components out of React Compiler auto-memoization. |
| **Runtime Tests** | Vitest + React Testing Library | `fallbackEmpty` defaulting to `null`, `<RenderProvider>` overrides, `SafeTime` UTC determinism, unit testing components with mock props without `<DIProvider>`, uncompiled `inject()` stub error, `transient`-in-render warning. |
| **HMR & E2E Integration** | Playwright + real Vite dev server | Type-only interface edits invalidating dependent TSX modules, Fast Refresh hook-order stability, source-map accuracy, memory stability over repeated HMR cycles. |
| **SSR & Concurrency** | Vite SSR + Next.js Webpack fixture | Concurrent request-scoped container isolation, zero hydration mismatches, explicit rejection of RSC / async Server Components. |

---

## 10. Phased Delivery Roadmap

| Phase | Scope | Concrete Exit Criteria |
|---|---|---|
| **Phase 0: TS 7.1 Feasibility Spikes** | Stable `typescript@7.1.x` async client, single-flight snapshot coordinator, branded JSX prototype, prop DI prototype, React Compiler check | Type-only edit invalidates dependent TSX in Vite HMR; explicit mock props work without `<DIProvider>`; generated output passes React Compiler & hook lint checks. |
| **Phase 1: Kernel Foundation** | Monorepo, project registry, ref-counted snapshot disposal, patch planner, directive-safe import manager, Vite plugin | Concurrent Vite cold-start transforms coalesce cleanly; overlapping patch conflicts fail deterministically; source maps stay accurate. |
| **Phase 2: Branded Render Layer** | `@render-layer/core`, `@render-layer/react`, JSX child visitor + `&&`/`?:` branch descent, `raw()`, `SafeTime` | Branded values render reactively; JSX attributes and arrays stay untouched; `{cond ? total : null}` renders nothing by default; SSR matches client. |
| **Phase 3: Explicit-Token DI** | `@render-layer/di`, `createToken()`, `inject(token)`, `useInject(token)`, TDZ guard, `transient` guard, `<DIProvider>` | Components inject via default props, pass unit tests without `<DIProvider>`, isolate concurrent SSR requests, and reject TDZ/utility-function edge cases. |
| **Phase 4: Automatic Type Tokens** | `inject<T>()` + `tokenOf<T>()` macro, canonical identity resolver, cross-package boundary rules | Client and server builds emit identical versioned hashes; unsupported generic/structural types fail with `createToken()` hints. |
| **Phase 5: Custom Rules (Experimental)** | `@render-layer/rules`, typed config, `fromPackage` symbol matching, narrow actions, inspector | Symbol-verified rules transform cleanly, diagnose conflicts, and remain inspectable in `vite-plugin-inspect`. |
| **Phase 6: Hardening & 1.0 Release** | Additional bundler adapters, benchmarks (100 / 500 / 2,000 components), package-boundary tests, docs | Full matrix green; no compiler deps in runtime graphs; p50/p95 cold & HMR latency published. |

---

## 11. Compatibility Matrix

| Dependency | Initial 1.0 Policy | Notes |
|---|---|---|
| **TypeScript** | `7.1.x` stable (bounded peer/dev range) | Uses `typescript/async`, `typescript/fs`, `typescript/ast`. `7.0.x` and `6.x` unsupported in the 7.1 backend. |
| **Node.js** | `>= 22.17` / `24.x` (pinned in `engines`) | Required for TS 7.1 native compiler client and `Symbol.dispose` / `Symbol.asyncDispose` lifecycle. |
| **React** | `>= 18.2` & `19.x` | Verified against React Fast Refresh and React Compiler. |
| **Bundler** | Vite (first-class); Rollup/Webpack/Rspack later | Documented plugin ordering per bundler. |