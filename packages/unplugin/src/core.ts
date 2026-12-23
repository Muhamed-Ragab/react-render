import fs from "node:fs";
import path from "node:path";
import { createUnplugin, type UnpluginInstance } from "unplugin";
import {
  formatCodeFrame,
  normalizePosixPath,
  ProjectManager,
  transformFile,
  type KernelDiagnostic,
} from "@render-layer/kernel";
import { validateRuleConfig, type CompilerConfig } from "@render-layer/rules";

export interface RenderLayerPluginOptions {
  /** Explicit path to tsconfig.json. Auto-discovered from file path if omitted. */
  tsconfig?: string;
  /** Enable branded JSX child auto-rendering. Defaults to true. */
  brandedRender?: boolean;
  /** Enable compile-time prop DI (`inject()`, `tokenOf()`). Defaults to true. */
  propDI?: boolean;
  /** Enable custom rules engine (Phase 5 experimental). Defaults to true when rules exist. */
  rules?: boolean;
  /** Custom compiler config including rules and diagnostic severity overrides. */
  compilerConfig?: CompilerConfig;
  /** Emit source maps from MagicString. Defaults to true. */
  sourceMap?: boolean;
  /** Optional diagnostic callback. Defaults to logging warnings/errors. */
  onDiagnostic?: (diagnostic: KernelDiagnostic, formatted: string) => void;
}

const SUPPORTED_EXT_RE = /\.(?:ts|tsx|mts|cts)$/;
const IGNORED_PATH_RE = /(?:^|\/)node_modules\/|\.d\.ts$|^virtual:|^\0/;

function stripQuery(id: string): string {
  const q = id.indexOf("?");
  return q === -1 ? id : id.slice(0, q);
}

function findNearestTsconfig(filePath: string): string | null {
  let dir = path.dirname(path.resolve(filePath));
  while (true) {
    const candidate = path.join(dir, "tsconfig.json");
    if (fs.existsSync(candidate)) {
      return normalizePosixPath(candidate);
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export const renderLayerUnplugin: UnpluginInstance<RenderLayerPluginOptions | undefined> =
  createUnplugin((rawOptions = {}) => {
    const config: CompilerConfig = rawOptions.compilerConfig ?? {};
    const configErrors = validateRuleConfig(config);
    if (configErrors.length > 0) {
      throw new Error(`Invalid @render-layer/unplugin config:\n- ${configErrors.join("\n- ")}`);
    }

    const manager = new ProjectManager();
    const resolvedTsconfig = rawOptions.tsconfig ? normalizePosixPath(rawOptions.tsconfig) : null;

    const getTsconfigForFile = (cleanId: string): string | null =>
      resolvedTsconfig ?? findNearestTsconfig(cleanId);

    return {
      name: "render-layer-compiler",
      enforce: "pre",

      transformInclude(id) {
        const cleanId = stripQuery(id);
        if (IGNORED_PATH_RE.test(cleanId.replace(/\\/g, "/"))) return false;
        return SUPPORTED_EXT_RE.test(cleanId);
      },

      async transform(code, id) {
        const cleanId = stripQuery(id);
        const tsconfigPath = getTsconfigForFile(cleanId);
        if (!tsconfigPath) return null;

        const ctx = await manager.getOrCreateProject(tsconfigPath);
        const result = await transformFile({
          filePath: cleanId,
          source: code,
          projectManager: manager,
          projectContext: ctx,
          config,
          sourceMap: rawOptions.sourceMap !== false,
          enableBrandedRender: rawOptions.brandedRender !== false,
          enablePropDI: rawOptions.propDI !== false,
          enableRules: rawOptions.rules !== false,
        });

        for (const diag of result.diagnostics) {
          const formatted = formatCodeFrame(code, diag);
          if (rawOptions.onDiagnostic) {
            rawOptions.onDiagnostic(diag, formatted);
          } else if (diag.severity === "error") {
            this.error(formatted);
          } else if (diag.severity === "warn") {
            this.warn(formatted);
          }
        }

        if (!result.changed) return null;
        return {
          code: result.code,
          map: result.map ?? undefined,
        };
      },

      async watchChange(id, change) {
        const cleanId = stripQuery(id);
        const tsconfigPath = getTsconfigForFile(cleanId);
        if (!tsconfigPath) return;
        const ctx = await manager.getOrCreateProject(tsconfigPath);
        manager.queueNotification(ctx, {
          filePath: cleanId,
          kind:
            change.event === "create" ? "create" : change.event === "delete" ? "delete" : "change",
        });
      },

      async buildEnd() {
        await manager.close();
      },

      vite: {
        async handleHotUpdate(hms) {
          const cleanId = stripQuery(hms.file);
          const tsconfigPath = getTsconfigForFile(cleanId);
          if (!tsconfigPath) return;
          const ctx = await manager.getOrCreateProject(tsconfigPath);
          manager.queueNotification(ctx, {
            filePath: cleanId,
            kind: "change",
          });

          // Semantic HMR invalidation: invalidate all affected downstream TSX modules
          const affected = manager.getAffectedFiles(ctx, cleanId);
          if (affected.size === 0) return;

          const extraModules = [...hms.modules];
          const seen = new Set(extraModules.map((m) => m.id));
          for (const depFile of affected) {
            const mods = hms.server.moduleGraph.getModulesByFile(depFile);
            if (!mods) continue;
            for (const mod of mods) {
              if (!seen.has(mod.id)) {
                seen.add(mod.id);
                extraModules.push(mod);
              }
            }
          }
          return extraModules;
        },
      },
    };
  });

export default renderLayerUnplugin;
