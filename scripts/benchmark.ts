import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { ProjectManager, transformFile } from "../packages/kernel/dist/index.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx]!.toFixed(2));
}

async function runBenchmark(componentCount: number): Promise<void> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `rl-bench-${componentCount}-`));
  const tsconfigPath = path.join(root, "tsconfig.json");
  fs.mkdirSync(path.join(root, "src"), { recursive: true });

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
          "@render-layer/react/di": [path.join(REPO_ROOT, "packages/react/dist/di/index.d.ts")],
        },
      },
      include: ["src/**/*.tsx"],
    }),
  );

  const files: Array<{ filePath: string; source: string }> = [];
  for (let i = 0; i < componentCount; i++) {
    const filePath = path.join(root, "src", `Component${i}.tsx`);
    const source = `import type { Branded } from "@render-layer/core";
import { createToken } from "@render-layer/core";
import { inject } from "@render-layer/di";
interface Svc${i} { run(): void; }
const Tok${i} = createToken<Svc${i}>("Svc${i}");
export function Component${i}({ price, svc = inject(Tok${i}) }: { price: Branded<number, "Currency">; svc?: Svc${i} }) {
  return <div onClick={() => svc.run()}>{price}</div>;
}
`;
    fs.writeFileSync(filePath, source);
    files.push({ filePath, source });
  }

  const manager = new ProjectManager();
  try {
    const coldStart = performance.now();
    const ctx = await manager.getOrCreateProject(tsconfigPath);
    const durations: number[] = [];

    for (const f of files) {
      const t0 = performance.now();
      await transformFile({
        filePath: f.filePath,
        source: f.source,
        projectManager: manager,
        projectContext: ctx,
      });
      durations.push(performance.now() - t0);
    }
    const coldTotal = performance.now() - coldStart;

    // Single-file HMR-style update
    const target = files[0]!;
    const updatedSource = target.source
      .replace("return <div", "return <section")
      .replace("</div>", "</section>");
    const hmrStart = performance.now();
    await transformFile({
      filePath: target.filePath,
      source: updatedSource,
      projectManager: manager,
      projectContext: ctx,
    });
    const hmrLatency = performance.now() - hmrStart;

    durations.sort((a, b) => a - b);
    console.log(
      `[bench ${componentCount} components] total=${coldTotal.toFixed(1)}ms | per-file p50=${percentile(durations, 50)}ms p95=${percentile(durations, 95)}ms | single-file HMR=${hmrLatency.toFixed(2)}ms`,
    );
  } finally {
    await manager.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

await runBenchmark(100);
await runBenchmark(500);
await runBenchmark(2000);
