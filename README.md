<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./apps/docs/public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./apps/docs/public/logo.svg" />
    <img alt="React Render Layer" src="./apps/docs/public/logo.svg" width="260" />
  </picture>
</p>

# React Render Layer

> **A TypeScript-aware React Compiler for configurable compile-time transformations.**

React Render Layer is a compiler and runtime platform that extends how React components are written and compiled.

It uses TypeScript semantic analysis to transform JSX, automate value rendering, inject dependencies, and apply custom transformations at compile time — without requiring repetitive application-level boilerplate.

## Why React Render Layer?

As React applications grow, repetitive patterns spread across components:

- **Repeated formatting logic:** Developers manually format currencies, percentages, dates, and domain-specific values throughout JSX.
- **Scattered dependency wiring:** Components rely on prop drilling, hidden context access, or module-level singletons to obtain services.
- **Inconsistent UI primitives:** Replacing native HTML elements with design-system components requires repetitive changes across the codebase.
- **Cross-cutting concerns:** Masking sensitive values, adding boundaries, sanitizing expressions, and instrumenting calls often require manually editing individual components.

React Render Layer moves these concerns into configurable compiler transformations.

## Core Capabilities

### 1. Branded-Value Auto-Rendering

Render branded TypeScript values directly in JSX without manually calling formatting functions.

```tsx
import { brandAs, raw } from "@render-layer/core";

const total = brandAs<"Currency">(129.99);
const discount = brandAs<"Percentage">(0.15);
const createdAt = brandAs<"ISODate">("2026-12-23T12:00:00.000Z");

// Automatically resolved through registered renderers.
<p>{total}</p>
<p>{discount}</p>
<p>{createdAt}</p>

// Explicit escape hatch.
<p>{raw(total)}</p>
```

Register renderers once at the application root:

```tsx
import { RenderProvider, SafeTime } from "@render-layer/react";

<RenderProvider
  renderers={{
    Currency: (value) => <strong>${value.toFixed(2)}</strong>,
    Percentage: (value) => <span>{(value * 100).toFixed(1)}%</span>,
    ISODate: (value) => <SafeTime value={value} timeZone="UTC" />,
  }}
>
  <App />
</RenderProvider>
```

### 2. Compile-Time Dependency Injection

Inject dependencies through component default parameters.

Instead of manually accessing contexts or passing services through multiple component layers, declare dependencies where they are needed.

```tsx
import { inject } from "@render-layer/di";

interface OrderCardProps {
  total: number;
  payments?: PaymentService;
  analytics?: AnalyticsService;
}

export function OrderCard({
  total,
  payments = inject(PaymentServiceToken),
  analytics = inject<AnalyticsService>(),
}: OrderCardProps) {
  return (
    <button
      onClick={() => {
        analytics.track("pay");
        payments.charge(total);
      }}
    >
      Pay Now
    </button>
  );
}
```

The compiler transforms the `inject()` expressions into runtime dependency resolution.

**Supported injection approaches:**

- Explicit token injection: `inject(PaymentServiceToken)`
- Type-based injection: `inject<AnalyticsService>()`
- Direct hook access: `useInject(PaymentServiceToken)`
- Testing overrides: pass dependencies directly through component props.

The DI container supports:

- Singleton, scoped, and transient lifetimes.
- Explicit and type-based tokens.
- Disposal and lifecycle management.
- Circular dependency diagnostics.

### 3. Configurable JSX Transformations

Define compiler rules once and apply them consistently across matching files.

React Render Layer supports five transformation actions:

| Action             | Purpose                                                       |
| ------------------ | ------------------------------------------------------------- |
| `replaceJsxTag`    | Replace JSX tags with custom components.                      |
| `wrapJsxComponent` | Wrap components with boundaries or providers.                 |
| `replaceJsxChild`  | Replace matched JSX child expressions.                        |
| `wrapExpression`   | Wrap expressions with custom functions.                       |
| `wrapCallResult`   | Wrap function call results for instrumentation or processing. |

Example:

```ts
import { defineCompilerConfig } from "@render-layer/rules";

export const compilerConfig = defineCompilerConfig({
  rules: [
    {
      id: "replace-button",
      files: /src\/components\/.+\.tsx$/,
      match: { jsxTag: "button" },
      action: {
        kind: "replaceJsxTag",
        component: "AppButton",
        from: "./AppButton.js",
      },
    },
    {
      id: "guard-secret",
      match: { jsxTag: "Secret" },
      action: {
        kind: "wrapJsxComponent",
        component: "AuditBoundary",
        from: "@acme/security",
      },
    },
    {
      id: "mask-email",
      match: { symbol: "email" },
      action: {
        kind: "replaceJsxChild",
        component: "MaskedEmail",
        from: "@acme/ui",
        valueProp: "address",
      },
    },
    {
      id: "sanitize-html",
      match: { symbol: "rawHtml" },
      action: {
        kind: "wrapExpression",
        callee: "sanitize",
        from: "@acme/security",
      },
    },
    {
      id: "track-price",
      match: { callName: "fetchPrice" },
      action: {
        kind: "wrapCallResult",
        callee: "recordMetric",
        from: "@acme/metrics",
      },
    },
  ],
});
```

**Compiler configuration features:**

- File-level regex filters.
- Rule priorities.
- JSX tag and symbol matching.
- Brand-based matching.
- Function call matching.
- Package-aware symbol matching through `fromPackage`.
- Automatic self-file recursion protection.

## How It Works

React Render Layer separates compilation from runtime execution.

### Compiler Layer

The compiler analyzes TypeScript source files and applies configured transformations.

Its responsibilities include:

- TypeScript semantic analysis.
- JSX and expression transformations.
- Dependency injection transformation.
- Import management.
- Patch planning.
- Compiler configuration and rule validation.
- Build-tool integration.

### Runtime Layer

The runtime provides the functionality required by transformed components.

Its responsibilities include:

- Branded-value rendering.
- React rendering providers.
- Dependency injection containers.
- Dependency resolution hooks.
- Lifecycle and disposal management.

### Before Compilation

```tsx
import { raw, type Branded } from "@render-layer/core";
import { inject } from "@render-layer/di";

interface OrderCardProps {
  total: Branded<number, "Currency">;
  payments?: PaymentService;
  analytics?: AnalyticsService;
}

export function OrderCard({
  total,
  payments = inject(PaymentServiceToken),
  analytics = inject<AnalyticsService>(),
}: OrderCardProps) {
  return (
    <section>
      <p>Total: {total}</p>
      <p>Raw: {raw(total)}</p>

      <button
        onClick={() => {
          analytics.track("pay");
          payments.charge(raw(total));
        }}
      >
        Pay Now
      </button>
    </section>
  );
}
```

### After Compilation

With a `replaceJsxTag` rule mapping `button` to `AppButton`, the compiler produces the equivalent transformed component:

```tsx
import { raw, type Branded } from "@render-layer/core";
import {
  useInject as __rl_useInject,
  AutoRender as __rl_AutoRender,
} from "@render-layer/react";
import { AppButton as __rl_AppButton } from "./AppButton.js";
import { tokenOf as __rl_tokenOf } from "@render-layer/di";

export function OrderCard({
  total,
  payments = __rl_useInject(PaymentServiceToken),
  analytics = __rl_useInject(__rl_tokenOf<AnalyticsService>()),
}: OrderCardProps) {
  return (
    <section>
      <p>
        Total: <__rl_AutoRender brand="Currency" value={total} />
      </p>

      <p>Raw: {raw(total)}</p>

      <__rl_AppButton
        onClick={() => {
          analytics.track("pay");
          payments.charge(raw(total));
        }}
      >
        Pay Now
      </__rl_AppButton>
    </section>
  );
}
```

The generated output illustrates the compiler transformations; the application code remains the source of truth.

## Integration

React Render Layer integrates with common JavaScript build tools through its unplugin adapters.

### Installation

```bash
bun add @render-layer/core @render-layer/di @render-layer/react
bun add -D @render-layer/unplugin
```

### Vite Integration

Register React Render Layer before the React plugin.

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteRenderLayer } from "@render-layer/unplugin/vite";

export default defineConfig({
  plugins: [
    viteRenderLayer({
      tsconfig: "./tsconfig.json",
      compilerConfig,
    }),
    react(),
  ],
});
```

### Supported Build Tools

| Build Tool | Adapter                          |
| ---------- | -------------------------------- |
| Vite       | `@render-layer/unplugin/vite`    |
| Rollup     | `@render-layer/unplugin/rollup`  |
| Webpack    | `@render-layer/unplugin/webpack` |
| Rspack     | `@render-layer/unplugin/rspack`  |
| esbuild    | `@render-layer/unplugin/esbuild` |

## Packages

React Render Layer is organized as a modular monorepo.

| Package                  | Responsibility                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `@render-layer/core`     | Branded types, `raw()`, `brandAs()`, and token primitives.                                                       |
| `@render-layer/di`       | DI container, dependency resolution, lifetimes, disposal, and diagnostics.                                       |
| `@render-layer/react`    | React providers, rendering components, and DI hooks.                                                             |
| `@render-layer/rules`    | Typed compiler configuration and rule validation.                                                                |
| `@render-layer/kernel`   | TypeScript semantic analysis, snapshot management, patch planning, import management, and transformation passes. |
| `@render-layer/unplugin` | Build-tool adapters for Vite, Rollup, Webpack, Rspack, and esbuild.                                              |

## Requirements

- Node.js `>= 22.17.0`
- Bun `1.x`
- TypeScript `7.1.x`
- React `19.x`

## Development

```bash
bun install
bun run build
bun run typecheck
bun run test
bun run test:boundaries
```

## Documentation

The documentation website lives in `apps/docs` (built with Fumadocs and TanStack Start).

```bash
bun run docs:dev
bun run docs:build
```

## Example

Explore the complete Vite example:

`examples/vite-spa`

It demonstrates branded-value rendering, explicit and type-based dependency injection, and JSX tag replacement in a multi-file React application.

```bash
bun run --cwd examples/vite-spa dev
```

## Benchmarks

Benchmarks run with TypeScript `7.1.2` and Node.js `v24.22.1`.

Run them using:

```bash
bun scripts/benchmark.ts
```

| Components | Cold Total | Per-file p50 | Per-file p95 | Single-file HMR |
| ---------- | ---------- | ------------ | ------------ | --------------- |
| 100        | 989.8ms    | 5.17ms       | 23.65ms      | 11.81ms         |
| 500        | 1993.1ms   | 3.00ms       | 6.09ms       | 8.72ms          |
| 2,000      | 6799.9ms   | 2.52ms       | 5.74ms       | 16.01ms         |

_Benchmark results are environment-dependent. Run the benchmark suite on your own hardware for comparable measurements._

## License

See [LICENSE](LICENSE) for license information.
