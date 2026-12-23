import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderLayerUnplugin } from "../../packages/unplugin/src/index.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

describe("unplugin Vite adapter", () => {
  it("filters out node_modules, .d.ts, and virtual modules", () => {
    const plugin = renderLayerUnplugin.vite({}) as {
      transformInclude?: (id: string) => boolean;
    };
    const include = plugin.transformInclude!;
    expect(include("/src/App.tsx")).toBe(true);
    expect(include("/src/App.tsx?v=123")).toBe(true);
    expect(include("/src/service.ts")).toBe(true);
    expect(include("/node_modules/react/index.ts")).toBe(false);
    expect(include("/src/types.d.ts")).toBe(false);
    expect(include("virtual:some-module.ts")).toBe(false);
    expect(include("\0vite/env.ts")).toBe(false);
  });

  it("transforms a module and invalidates downstream consumers via semantic HMR", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rl-unplugin-test-"));
    try {
      const tsconfigPath = path.join(root, "tsconfig.json");
      fs.writeFileSync(
        tsconfigPath,
        JSON.stringify({
          compilerOptions: {
            target: "ES2023",
            module: "ESNext",
            moduleResolution: "Bundler",
            jsx: "react-jsx",
            strict: true,
            skipLibCheck: true,
            paths: {
              "@render-layer/core": [path.join(REPO_ROOT, "packages/core/dist/index.d.ts")],
              "@render-layer/di": [path.join(REPO_ROOT, "packages/di/dist/index.d.ts")],
              "@render-layer/react/render": [
                path.join(REPO_ROOT, "packages/react/dist/render/index.d.ts"),
              ],
            },
          },
          include: ["src/**/*.ts", "src/**/*.tsx"],
        }),
      );
      fs.mkdirSync(path.join(root, "src"), { recursive: true });

      const typesFile = path.join(root, "src/types.ts");
      const appFile = path.join(root, "src/App.tsx");
      fs.writeFileSync(
        typesFile,
        `import type { Branded } from "@render-layer/core";
export interface Invoice { total: Branded<number, "Currency">; }
`,
      );
      const appSource = `import type { Invoice } from "./types";
export function View({ inv }: { inv: Invoice }) {
  return <div>{inv.total}</div>;
}
`;
      fs.writeFileSync(appFile, appSource);

      const plugin = renderLayerUnplugin.vite({
        tsconfig: tsconfigPath,
      }) as {
        transform: (
          this: { warn: (m: string) => void; error: (m: string) => void },
          code: string,
          id: string,
        ) => Promise<{ code: string; map?: unknown } | null>;
        handleHotUpdate: (ctx: {
          file: string;
          modules: Array<{ id: string }>;
          server: {
            moduleGraph: {
              getModulesByFile: (file: string) => Set<{ id: string }> | undefined;
            };
          };
        }) => Promise<Array<{ id: string }> | undefined>;
        buildEnd: () => Promise<void>;
      };

      const warnings: string[] = [];
      const errors: string[] = [];
      const transformed = await plugin.transform.call(
        { warn: (m) => warnings.push(m), error: (m) => errors.push(m) },
        appSource,
        appFile,
      );

      expect(errors).toEqual([]);
      expect(transformed).not.toBeNull();
      expect(transformed!.code).toContain('<__rl_AutoRender brand="Currency" value={inv.total} />');

      const normalizedApp = appFile.replace(/\\/g, "/");
      const hmrResult = await plugin.handleHotUpdate({
        file: typesFile,
        modules: [{ id: typesFile }],
        server: {
          moduleGraph: {
            getModulesByFile: (f) =>
              f.replace(/\\/g, "/") === normalizedApp
                ? new Set([{ id: appFile }])
                : undefined,
          },
        },
      });

      expect(hmrResult?.map((m) => m.id)).toContain(appFile);
      await plugin.buildEnd();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
