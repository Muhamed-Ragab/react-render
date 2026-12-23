# `@render-layer/unplugin`

Bundler adapters for React Render Layer supporting **Vite**, **Rollup**, **Webpack**, **Rspack**, and **esbuild**.

## Install

```bash
bun add -D @render-layer/unplugin
```

## Vite

Register `viteRenderLayer` **before** `@vitejs/plugin-react`:

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteRenderLayer } from "@render-layer/unplugin/vite";

export default defineConfig({
  plugins: [
    viteRenderLayer({
      tsconfig: "./tsconfig.json",
      compilerConfig: {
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
      },
    }),
    react(),
  ],
});
```

## Exports

- `@render-layer/unplugin/vite`
- `@render-layer/unplugin/rollup`
- `@render-layer/unplugin/webpack`
- `@render-layer/unplugin/rspack`
- `@render-layer/unplugin/esbuild`

## Docs

See the main repository for full documentation and examples:
https://github.com/Muhamed-Ragab/react-render
