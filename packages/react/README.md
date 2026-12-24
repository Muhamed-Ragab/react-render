# `@render-layer/react`

React runtime components and hooks for React Render Layer.

## Key Exports

- **`RenderProvider`** — registers renderers for branded TypeScript types across the React component tree.
- **`AutoRender`** — runtime target component emitted by `@render-layer/kernel`'s `branded-render` pass (`@render-layer/react/render`).
- **`SafeTime`** — hydration-safe date/time rendering component.
- **`DIProvider` / `useInject()`** — React context provider and hook for resolving dependencies from a `DIContainer`.

## Usage

```tsx
import { RenderProvider, SafeTime } from "@render-layer/react";

<RenderProvider
  renderers={{
    Currency: (value) => <strong>${value.toFixed(2)}</strong>,
    ISODate: (value) => <SafeTime value={value} timeZone="UTC" />,
  }}
>
  <App />
</RenderProvider>;
```
