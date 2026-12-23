# `@render-layer/react`

React 19 runtime providers, components, and hooks for branded-value auto-rendering and dependency injection.

## Install

```bash
bun add @render-layer/core @render-layer/di @render-layer/react
```

## Usage

```tsx
import { createContainer } from "@render-layer/di";
import { DIProvider, RenderProvider, SafeTime } from "@render-layer/react";

const container = createContainer({ name: "app-root" });

export function App({ children }: { children: React.ReactNode }) {
  return (
    <DIProvider container={container} name="AppRoot">
      <RenderProvider
        renderers={{
          Currency: (value) => <strong>${value.toFixed(2)}</strong>,
          Percentage: (value) => <span>{(value * 100).toFixed(1)}%</span>,
          ISODate: (value) => <SafeTime value={value} timeZone="UTC" />,
        }}
      >
        {children}
      </RenderProvider>
    </DIProvider>
  );
}
```

## Exports

- `@render-layer/react` — `RenderProvider`, `AutoRender`, `SafeTime`, `DIProvider`, `useInject`, `useDIContainerOptional`
- `@render-layer/react/render`
- `@render-layer/react/di`

## Docs

See the main repository for full documentation and examples:
https://github.com/Muhamed-Ragab/react-render
