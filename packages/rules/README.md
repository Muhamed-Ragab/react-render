# `@render-layer/rules`

Typed compiler rule definitions and validation for React Render Layer custom AST transforms.

## Install

```bash
bun add -D @render-layer/rules
```

## Usage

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
  ],
});
```

## Supported Rule Actions

- `replaceJsxTag` — replace a JSX tag name in place (with automatic self-file recursion protection)
- `wrapJsxComponent` — wrap matched JSX elements in a component boundary (with automatic self-file recursion protection)
- `replaceJsxChild` — replace a matched JSX child expression with a component
- `wrapExpression` — wrap a matched JSX expression in a helper call
- `wrapCallResult` — wrap a matched function call result

## Docs

See the main repository for full documentation and examples:
https://github.com/Muhamed-Ragab/react-render
