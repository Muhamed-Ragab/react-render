import { describe, expect, it } from "vitest";
import {
  applyPatches,
  findDirectivePrologueEnd,
  ImportManager,
  ReverseDependencyGraph,
} from "../../packages/kernel/src/index.js";

describe("patch planner", () => {
  it("applies non-overlapping replacements and returns a source map", () => {
    const src = `const a = foo;\nconst b = bar;\n`;
    const res = applyPatches(src, "test.ts", [
      { kind: "replace", start: 10, end: 13, content: "FOO", owner: "pass-a" },
      { kind: "replace", start: 25, end: 28, content: "BAR", owner: "pass-b" },
    ]);
    expect(res.changed).toBe(true);
    expect(res.diagnostics).toHaveLength(0);
    expect(res.code).toBe(`const a = FOO;\nconst b = BAR;\n`);
    expect(res.map).not.toBeNull();
    expect(res.map?.mappings).toBeTruthy();
  });

  it("reports RL_PATCH_CONFLICT on overlapping replacements", () => {
    const src = `const x = helloWorld;`;
    const res = applyPatches(src, "conflict.ts", [
      { kind: "replace", start: 10, end: 18, content: "A", owner: "pass-1" },
      { kind: "replace", start: 15, end: 20, content: "B", owner: "pass-2" },
    ]);
    expect(res.changed).toBe(false);
    expect(res.diagnostics).toHaveLength(1);
    expect(res.diagnostics[0]?.code).toBe("RL_PATCH_CONFLICT");
  });

  it("orders multiple insert-before patches deterministically by order", () => {
    const src = `body();`;
    const res = applyPatches(src, "order.ts", [
      { kind: "insert-before", at: 0, content: "second();\n", owner: "b", order: 20 },
      { kind: "insert-before", at: 0, content: "first();\n", owner: "a", order: 10 },
    ]);
    expect(res.code).toBe("first();\nsecond();\nbody();");
  });
});

describe("ImportManager & directive prologue preservation", () => {
  it("inserts generated imports strictly after 'use client'", () => {
    const src = `"use client";\nexport function App() { return null; }\n`;
    const imports = new ImportManager(src);
    const alias = imports.ensureNamedImport("@render-layer/react/render", "AutoRender");
    expect(alias).toBe("__rl_AutoRender");

    const res = applyPatches(src, "App.tsx", imports.toPatches());
    expect(
      res.code.startsWith(
        `"use client";\nimport { AutoRender as __rl_AutoRender } from "@render-layer/react/render";\n`,
      ),
    ).toBe(true);
  });

  it("handles BOM + hashbang + 'use server' prologue", () => {
    const src = `\uFEFF#!/usr/bin/env node\n'use server';\nexport const x = 1;\n`;
    const end = findDirectivePrologueEnd(src);
    expect(src.slice(end)).toBe("export const x = 1;\n");
  });

  it("allocates collision-free local aliases", () => {
    const src = `const __rl_AutoRender = 1; const __rl_AutoRender_1 = 2;`;
    const imports = new ImportManager(src, ["__rl_AutoRender", "__rl_AutoRender_1"]);
    const alias = imports.ensureNamedImport("@render-layer/react/render", "AutoRender");
    expect(alias).toBe("__rl_AutoRender_2");
  });
});

describe("ReverseDependencyGraph", () => {
  it("tracks transitive dependents and replaces stale edges", () => {
    const graph = new ReverseDependencyGraph();
    graph.setDependencies("a.tsx", ["types.ts"]);
    graph.setDependencies("page.tsx", ["a.tsx"]);

    expect(Array.from(graph.getAffected("types.ts")).sort()).toEqual(["a.tsx", "page.tsx"]);

    // Replace edges so a.tsx no longer depends on types.ts
    graph.setDependencies("a.tsx", ["other.ts"]);
    expect(graph.getAffected("types.ts").size).toBe(0);
    expect(Array.from(graph.getAffected("other.ts")).sort()).toEqual(["a.tsx", "page.tsx"]);
  });
});
