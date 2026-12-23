import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const RUNTIME_PACKAGES = ["core", "di", "react"];
const FORBIDDEN_PACKAGES = ["typescript", "magic-string", "unplugin"];
const FORBIDDEN_IMPORT_RE =
  /(?:from|import\s*\(|require\s*\()\s*["'](typescript|magic-string|unplugin)(?:\/[^"']*)?["']/g;

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("package boundaries", () => {
  for (const pkg of RUNTIME_PACKAGES) {
    it(`@render-layer/${pkg} must not depend on compiler packages`, () => {
      const pkgJsonPath = path.join(ROOT, "packages", pkg, "package.json");
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")) as {
        dependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };
      const allDeps = {
        ...pkgJson.dependencies,
        ...pkgJson.peerDependencies,
      };
      for (const forbidden of FORBIDDEN_PACKAGES) {
        expect(allDeps[forbidden], `@render-layer/${pkg} lists ${forbidden}`).toBeUndefined();
      }
    });

    it(`@render-layer/${pkg} source files must not import compiler packages`, () => {
      const srcDir = path.join(ROOT, "packages", pkg, "src");
      const files = collectSourceFiles(srcDir);
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const content = fs.readFileSync(file, "utf8");
        const matches = [...content.matchAll(FORBIDDEN_IMPORT_RE)].map((m) => m[1]);
        expect(
          matches,
          `${path.relative(ROOT, file)} imports forbidden package(s): ${matches.join(", ")}`,
        ).toEqual([]);
      }
    });
  }
});
