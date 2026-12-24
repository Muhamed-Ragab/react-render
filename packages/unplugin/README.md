# `@render-layer/unplugin`

Bundler plugin adapters wrapping `@render-layer/kernel` via `unplugin`.

## Supported Bundlers

- **Vite:** `import { viteRenderLayer } from "@render-layer/unplugin/vite";`
- **Rollup:** `import { rollupRenderLayer } from "@render-layer/unplugin/rollup";`
- **Webpack:** `import { webpackRenderLayer } from "@render-layer/unplugin/webpack";`
- **Rspack:** `import { rspackRenderLayer } from "@render-layer/unplugin/rspack";`
- **esbuild:** `import { esbuildRenderLayer } from "@render-layer/unplugin/esbuild";`

## Vite Example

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
            id: "replace-button-with-app-button",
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
