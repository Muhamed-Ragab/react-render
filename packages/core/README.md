# `@render-layer/core`

Zero-runtime-dependency core primitives for React Render Layer.

## What It Provides

- **Brand types** — TypeScript branded type definitions for domain values (e.g. `Currency`, `Percentage`, `ISODate`).
- **`brandAs()`** — marks a value with a compile-time brand for auto-rendering in JSX.
- **`raw()`** — explicit escape hatch to opt a branded value out of auto-rendering.
- **Injection token primitives** — `InjectionToken` types and label formatting helpers (`formatTokenLabel`) shared across `@render-layer/di`, `@render-layer/react`, and `@render-layer/kernel`.

## Usage

```ts
import { brandAs, raw } from "@render-layer/core";

const total = brandAs<"Currency">(129.99);
// Rendered via registered Currency renderer: <p>{total}</p>
// Rendered as plain value: <p>{raw(total)}</p>
```
