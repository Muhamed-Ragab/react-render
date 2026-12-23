# React Render Layer & Compile-Time DI

A TypeScript `7.1.x`-aware React compiler plugin and runtime platform providing:

1. **Branded-value JSX auto-rendering** (`Branded<T, K>`, `raw()`, `<RenderProvider>`, `<AutoRender>`, `<SafeTime>`).
2. **Compile-time default-prop dependency injection** (`createToken()`, `inject(token)`, `inject<T>()`, `tokenOf<T>()`, `<DIProvider>`, `useInject()`).
3. **Experimental custom compiler rules** (`defineCompilerConfig()` with symbol-verified `fromPackage` matching).

See [react_render_layer_implementation_plan.md](./react_render_layer_implementation_plan.md) for the full architecture specification.

## Packages

| Package | Description |
| :--- | :--- |
| `@render-layer/core` | Brand types, `raw()`, `brandAs()`, and token primitives (zero runtime deps) |
| `@render-layer/di` | `DIContainer`, lifetimes (`singleton`/`scoped`/`transient`), disposal, cycle diagnostics, and uncompiled macro stubs |
| `@render-layer/react` | `<RenderProvider>`, `<AutoRender>`, `<SafeTime>`, `<DIProvider>`, `useDIContainerOptional()`, `useInject()` |
| `@render-layer/rules` | Typed compiler rule configuration and validation |
| `@render-layer/kernel` | TypeScript 7.1 `typescript/async` single-flight snapshot manager, patch planner, directive-safe import manager, semantic analysis, and transform passes |
| `@render-layer/unplugin` | Vite (with semantic HMR invalidation), Rollup, Webpack, Rspack, and esbuild adapters |

## Requirements

- **Node.js** `>= 22.17.0`
- **pnpm** `12.x`
- **TypeScript** `7.1.x`

## Scripts

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm test:boundaries
```

## Example

See [examples/vite-spa](./examples/vite-spa) for a Vite + React example wiring `viteRenderLayer` with branded rendering and prop DI.
