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
