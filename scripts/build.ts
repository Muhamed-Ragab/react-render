import fs from "node:fs";
import path from "node:path";

interface PackageSpec {
  dir: string;
  target: "browser" | "node";
}

const PACKAGES: PackageSpec[] = [
  { dir: "packages/core", target: "browser" },
  { dir: "packages/rules", target: "node" },
  { dir: "packages/di", target: "browser" },
  { dir: "packages/react", target: "browser" },
  { dir: "packages/kernel", target: "node" },
  { dir: "packages/unplugin", target: "node" },
];

const ROOT = path.resolve(import.meta.dirname, "..");

function resolveEntrypoints(pkgDir: string, pkgJson: Record<string, unknown>): string[] {
  const srcDir = path.join(pkgDir, "src");
  const exportsField = pkgJson.exports as Record<string, { import?: string }> | undefined;
  if (!exportsField) {
    return [path.join(srcDir, "index.ts")];
  }

  const entries: string[] = [];
  for (const target of Object.values(exportsField)) {
    const importPath = target.import;
    if (!importPath) continue;
    const rel = importPath.replace(/^\.\/dist\//, "").replace(/\.js$/, "");
    const tsCandidate = path.join(srcDir, `${rel}.ts`);
    const tsxCandidate = path.join(srcDir, `${rel}.tsx`);
    if (fs.existsSync(tsCandidate)) {
      entries.push(tsCandidate);
    } else if (fs.existsSync(tsxCandidate)) {
      entries.push(tsxCandidate);
    } else {
      throw new Error(`Entrypoint not found for export "${importPath}" in ${pkgDir}`);
    }
  }
  return entries;
}

async function emitDeclarations(pkgDir: string, name: string): Promise<void> {
  const proc = Bun.spawn(
    ["bunx", "tsc", "-p", path.join(pkgDir, "tsconfig.json"), "--emitDeclarationOnly"],
    {
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    throw new Error(`Declaration emit failed for ${name} (exit code ${exitCode})`);
  }
}

async function buildPackage(spec: PackageSpec): Promise<void> {
  const started = performance.now();
  const pkgDir = path.join(ROOT, spec.dir);
  const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8")) as Record<
    string,
    unknown
  >;
  const name = String(pkgJson.name ?? spec.dir);
  const outdir = path.join(pkgDir, "dist");
  const entrypoints = resolveEntrypoints(pkgDir, pkgJson);

  fs.rmSync(outdir, { recursive: true, force: true });

  const result = await Bun.build({
    entrypoints,
    root: path.join(pkgDir, "src"),
    outdir,
    target: spec.target,
    format: "esm",
    splitting: false,
    sourcemap: "linked",
    packages: "external",
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error(`Bun.build failed for ${name}`);
  }

  await emitDeclarations(pkgDir, name);

  const elapsed = (performance.now() - started).toFixed(1);
  console.log(`✓ ${name} (${result.outputs.length} files) [${elapsed}ms]`);
}

async function main(): Promise<void> {
  const totalStart = performance.now();
  for (const spec of PACKAGES) {
    await buildPackage(spec);
  }
  const totalElapsed = (performance.now() - totalStart).toFixed(1);
  console.log(`\nBuilt ${PACKAGES.length} packages in ${totalElapsed}ms`);
}

await main();
