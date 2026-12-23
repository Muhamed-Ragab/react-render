# React Render Layer & Compile-Time DI

> **Write clean domain values, inject services like props, and swap HTML tags globally — without runtime boilerplate.**

## The Problem

In large React apps, three kinds of boilerplate quietly take over every component:

1. **Formatting soup in JSX.** Developers repeat `formatCurrency(order.total)`, `formatPercent(order.discount)`, and `<SafeTime value={order.createdAt} />` in hundreds of places. Miss one, and a raw number like `129.99` or an ISO string leaks straight into the UI.
2. **Rigid service wiring & painful testing.** Components pull dependencies through hidden `useContext()` hooks, module singletons, or prop drilling. Writing a unit test or swapping an implementation means mocking modules or wrapping trees in layers of providers.
3. **All-or-nothing design system migrations.** Replacing every plain `<button>` or `<input>` with your design system's `<AppButton>` usually means touching hundreds of files, fighting merge conflicts, and chasing stragglers in code review.

## The Solution

A TypeScript `7.1.x`-aware React compiler plugin and runtime platform that moves that repetition to compile time:

1. **Branded-value JSX auto-rendering** — render `Branded<number, "Currency">`, `Branded<number, "Percentage">`, and `Branded<string, "ISODate">` directly in JSX with zero manual formatting calls (plus `raw()` as an escape hatch).
2. **Compile-time default-prop dependency injection** — inject services into optional component props via `inject(token)` or type-based `inject<T>()`.
3. **Custom compiler rules** — transform JSX tags, children, expressions, and call results with `defineCompilerConfig()`, with automatic self-file recursion protection.

## How It Compiles

### Before (what you write)

```tsx
import { raw, type Branded } from "@render-layer/core";
import { inject } from "@render-layer/di";
import { PaymentServiceToken, type AnalyticsService, type PaymentService } from "./services";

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
      <button onClick={() => { analytics.track("pay"); payments.charge(raw(total)); }}>
        Pay Now
      </button>
    </section>
  );
}
```

### After (compiled output)

With `viteRenderLayer` configured with a `replaceJsxTag` rule mapping `button` → `AppButton`:

```tsx
import { raw, type Branded } from "@render-layer/core";
import { useInject as __rl_useInject } from "@render-layer/react";
import { AutoRender as __rl_AutoRender } from "@render-layer/react";
import { AppButton as __rl_AppButton } from "./AppButton.js";
import { tokenOf as __rl_tokenOf } from "@render-layer/di";
import { PaymentServiceToken, type AnalyticsService, type PaymentService } from "./services";

export function OrderCard({
  total,
  payments = __rl_useInject(PaymentServiceToken),
  analytics = __rl_useInject(__rl_tokenOf<AnalyticsService>()),
}: OrderCardProps) {
  return (
    <section>
      <p>Total: <__rl_AutoRender brand="Currency" value={total} /></p>
      <p>Raw: {raw(total)}</p>
      <__rl_AppButton onClick={() => { analytics.track("pay"); payments.charge(raw(total)); }}>
        Pay Now
      </__rl_AppButton>
    </section>
  );
}
```

## Ways to Use It

### 1. Branded-Value Auto-Rendering

Tag values with `brandAs<"Currency">`, `brandAs<"Percentage">`, or `brandAs<"ISODate">`, register renderers once in `<RenderProvider>`, and drop them straight into JSX:

```tsx
import { brandAs, raw, type Branded } from "@render-layer/core";
import { AutoRender, RenderProvider, SafeTime } from "@render-layer/react";

// At app root:
<RenderProvider
  renderers={{
    Currency: (value) => <strong>${value.toFixed(2)}</strong>,
    Percentage: (value) => <span>{(value * 100).toFixed(1)}%</span>,
    ISODate: (value) => <SafeTime value={value} timeZone="UTC" />,
  }}
>
  <App />
</RenderProvider>

// In data:
const total = brandAs<"Currency">(129.99);
const createdAt = brandAs<"ISODate">("2026-12-23T12:00:00.000Z");

// In components:
<p>{total}</p>                        // Auto-rendered as <strong>$129.99</strong>
<p>{raw(total)}</p>                   // Escape hatch: renders plain 129.99
<p>{showDiscount ? discount : null}</p> // Works inside ternaries too
<AutoRender brand="Currency" value={total} /> // Explicit component usage
```

### 2. Compile-Time Dependency Injection

Bind services to a `DIContainer` with explicit tokens (`createToken()`) or type-based tokens (`tokenOf<T>()`), supporting `singleton`, `scoped`, and `transient` lifetimes:

```tsx
import { createToken } from "@render-layer/core";
import { createContainer, inject, tokenOf } from "@render-layer/di";
import { DIProvider, useInject } from "@render-layer/react";

export const PaymentServiceToken = createToken<PaymentService>("PaymentService");

const container = createContainer({ name: "app-root" });
container.bind(PaymentServiceToken, { useValue: paymentService });
container.bind<AnalyticsService>(tokenOf<AnalyticsService>(), { useValue: analyticsService });

// Wrap your app root:
<DIProvider container={container} name="AppRoot">
  <App />
</DIProvider>
```

You can consume injected services in three ways:

1. **Explicit token default prop:** `payments = inject(PaymentServiceToken)`
2. **Type-based default prop:** `analytics = inject<AnalyticsService>()`
3. **Hook inside a component:** `const payments = useInject(PaymentServiceToken)`
4. **Testing / overrides:** pass the prop directly — `<OrderCard total={total} payments={mockPayments} />` bypasses the container completely.

### 3. Custom Compiler Rules (`defineCompilerConfig()`)

Target files with `files` regex filters, order rules with `priority`, and verify imports with symbol-level `fromPackage` matching. All five rule actions are supported:

| Action `kind` | Matcher | What It Does |
| :--- | :--- | :--- |
| `replaceJsxTag` | `jsxTag` | Replaces `<button ...>...</button>` with `<AppButton ...>...</AppButton>` (auto-skips target file to avoid recursion) |
| `wrapJsxComponent` | `jsxTag` | Wraps `<Secret />` in `<AuditBoundary><Secret /></AuditBoundary>` (auto-skips target file) |
| `replaceJsxChild` | `symbol` / `brand` | Replaces `{email}` with `<MaskedEmail address={email} />` |
| `wrapExpression` | `symbol` / `brand` | Wraps `{expr}` in `formatExpr(expr)` |
| `wrapCallResult` | `callName` | Wraps `fetchPrice()` in `recordMetric(fetchPrice())` |

```ts
import { defineCompilerConfig } from "@render-layer/rules";

export const compilerConfig = defineCompilerConfig({
  rules: [
    // Replace intrinsic HTML tags globally
    {
      id: "replace-button",
      files: /src\/components\/.+\.tsx$/,
      match: { jsxTag: "button" },
      action: { kind: "replaceJsxTag", component: "AppButton", from: "./AppButton.js" },
    },
    // Wrap sensitive components in a boundary
    {
      id: "guard-secret",
      match: { jsxTag: "Secret" },
      action: { kind: "wrapJsxComponent", component: "AuditBoundary", from: "@acme/security" },
    },
    // Replace a matched JSX child expression
    {
      id: "mask-email",
      match: { symbol: "email" },
      action: { kind: "replaceJsxChild", component: "MaskedEmail", from: "@acme/ui", valueProp: "address" },
    },
    // Wrap a matched expression
    {
      id: "sanitize-html",
      match: { symbol: "rawHtml" },
      action: { kind: "wrapExpression", callee: "sanitize", from: "@acme/security" },
    },
    // Instrument a function call result
    {
      id: "track-price",
      match: { callName: "fetchPrice" },
      action: { kind: "wrapCallResult", callee: "recordMetric", from: "@acme/metrics" },
    },
  ],
});
```

## Integration

Install the runtime packages and the unplugin adapter:

```bash
bun add @render-layer/core @render-layer/di @render-layer/react
bun add -D @render-layer/unplugin
```

Register the plugin **before** your React plugin:

```ts
// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteRenderLayer } from "@render-layer/unplugin/vite";

export default defineConfig({
  plugins: [
    viteRenderLayer({ tsconfig: "./tsconfig.json", compilerConfig }),
    react(),
  ],
});
```

Supported bundler adapters from `@render-layer/unplugin`:
- `@render-layer/unplugin/vite`
- `@render-layer/unplugin/rollup`
- `@render-layer/unplugin/webpack`
- `@render-layer/unplugin/rspack`
- `@render-layer/unplugin/esbuild`

## Packages

| Package | Description |
| :--- | :--- |
| `@render-layer/core` | Brand types (`Branded<T, K>`, `Unbrand<T>`), `raw()`, `brandAs()`, and token primitives (zero runtime deps) |
| `@render-layer/di` | `DIContainer`, lifetimes (`singleton`/`scoped`/`transient`), disposal, cycle diagnostics, and uncompiled macro stubs |
| `@render-layer/react` | `<RenderProvider>`, `<AutoRender>`, `<SafeTime>`, `<DIProvider>`, `useDIContainerOptional()`, `useInject()` |
| `@render-layer/rules` | Typed compiler rule configuration (`defineCompilerConfig()`) and validation |
| `@render-layer/kernel` | TypeScript 7.1 `typescript/async` single-flight snapshot manager, patch planner, directive-safe import manager, semantic analysis, and transform passes |
| `@render-layer/unplugin` | Vite (with semantic HMR invalidation), Rollup, Webpack, Rspack, and esbuild adapters |

## Requirements

- **Node.js** `>= 22.17.0`
- **Bun** `1.x`
- **TypeScript** `7.1.x`
- **React** `19.x`

## Scripts

```bash
bun install
bun run build
bun run typecheck
bun run test
bun run test:boundaries
```

## Example

See [examples/vite-spa](./examples/vite-spa) for a complete Vite 8 + React 19 multi-file order dashboard wiring `viteRenderLayer` with branded rendering, explicit & type-based prop DI, and `replaceJsxTag`.

```bash
bun run --cwd examples/vite-spa dev
```

## Benchmarks (TypeScript `7.1.2`, Node.js `v24.22.1`)

Run with `bun scripts/benchmark.ts`:

| Components | Cold Total | Per-file p50 | Per-file p95 | Single-file HMR |
| :--- | :--- | :--- | :--- | :--- |
| 100 | `989.8ms` | `5.17ms` | `23.65ms` | `11.81ms` |
| 500 | `1993.1ms` | `3.00ms` | `6.09ms` | `8.72ms` |
| 2,000 | `6799.9ms` | `2.52ms` | `5.74ms` | `16.01ms` |
