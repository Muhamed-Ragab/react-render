import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProjectManager, transformFile } from "../../packages/kernel/src/index.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

function createTempProject(): { root: string; tsconfigPath: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rl-ts71-test-"));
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
        baseUrl: ".",
        paths: {
          "@render-layer/core": [path.join(REPO_ROOT, "packages/core/dist/index.d.ts")],
          "@render-layer/di": [path.join(REPO_ROOT, "packages/di/dist/index.d.ts")],
          "@render-layer/react/render": [
            path.join(REPO_ROOT, "packages/react/dist/render/index.d.ts"),
          ],
          "@render-layer/react/di": [path.join(REPO_ROOT, "packages/react/dist/di/index.d.ts")],
        },
      },
      include: ["src/**/*.ts", "src/**/*.tsx"],
    }),
  );
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  return { root, tsconfigPath };
}

describe("TypeScript 7.1 compiler kernel", () => {
  let tmp: { root: string; tsconfigPath: string };
  let manager: ProjectManager;

  beforeAll(() => {
    tmp = createTempProject();
    // Seed initial files so TS 7.1 program sees them
    fs.writeFileSync(
      path.join(tmp.root, "src/branded.tsx"),
      `import { raw, type Branded } from "@render-layer/core";
interface Order {
  total: Branded<number, "Currency">;
  mixed: Branded<number, "Currency"> | number;
  items: Branded<number, "Currency">[];
}
export function Summary({ order, show, isDebug }: { order: Order; show: boolean; isDebug: boolean }) {
  return (
    <div data-raw={order.total}>
      <span id="plain">{order.total}</span>
      <span id="raw">{raw(order.total)}</span>
      <span id="ignored">{/* @render-ignore */ order.total}</span>
      <span id="and">{show && order.total}</span>
      <span id="ternary">{show ? order.total : null}</span>
      <span id="ternary-raw">{isDebug ? raw(order.total) : order.total}</span>
      <span id="mixed">{order.mixed}</span>
      <span id="arr">{order.items}</span>
      <span id="tpl">{\`Total: \${order.total}\`}</span>
    </div>
  );
}
`,
    );

    fs.writeFileSync(
      path.join(tmp.root, "src/prop-di.tsx"),
      `"use client";
import { createToken } from "@render-layer/core";
import { inject, tokenOf } from "@render-layer/di";

export interface PaymentService {
  charge(amount: number): void;
}
export class GenericBox<T> {
  value!: T;
}
export const PaymentToken = createToken<PaymentService>("PaymentService");

export function Checkout({ orderId, payments = inject(PaymentToken) }: { orderId: string; payments?: PaymentService }) {
  return <button onClick={() => payments.charge(50)}>{orderId}</button>;
}

export const AutoCheckout = ({ payments = inject<PaymentService>() }: { payments?: PaymentService }) => (
  <button onClick={() => payments.charge(10)}>Auto</button>
);

export const manualToken = tokenOf<PaymentService>();
export const badGenericToken = tokenOf<GenericBox<string>>();
export const badPrimitiveToken = tokenOf<string>();

const defaultCount = 1;
export function TdzComponent({ count = defaultCount, payments = inject(PaymentToken) }: { count?: number; payments?: PaymentService }) {
  const defaultCount = 2;
  return <div>{count}{payments.charge(1)}</div>;
}

export function VarCollisionComponent({ count = 1, payments = inject(PaymentToken) }: { count?: number; payments?: PaymentService }) {
  var count = 2;
  return <div>{count}{payments.charge(1)}</div>;
}

export async function AsyncServerComponent({ payments = inject(PaymentToken) }: { payments?: PaymentService }) {
  return <div>{payments.charge(1)}</div>;
}
`,
    );

    fs.writeFileSync(path.join(tmp.root, "src/diverged.tsx"), `export const x = 1;\n`);

    manager = new ProjectManager();
  });

  afterAll(async () => {
    await manager.close();
    fs.rmSync(tmp.root, { recursive: true, force: true });
  });

  it("transforms branded JSX children with && / ?: descent and respects escape hatches", async () => {
    const filePath = path.join(tmp.root, "src/branded.tsx");
    const source = fs.readFileSync(filePath, "utf8");
    const ctx = await manager.getOrCreateProject(tmp.tsconfigPath);

    const res = await transformFile({
      filePath,
      source,
      projectManager: manager,
      projectContext: ctx,
      enablePropDI: false,
    });

    expect(res.changed).toBe(true);
    expect(res.map).not.toBeNull();

    // Plain branded child transformed
    expect(res.code).toContain(
      '<span id="plain"><__rl_AutoRender brand="Currency" value={order.total} /></span>',
    );
    // JSX attribute left untouched
    expect(res.code).toContain("data-raw={order.total}");
    // raw() escape hatch left untouched
    expect(res.code).toContain('<span id="raw">{raw(order.total)}</span>');
    // /* @render-ignore */ left untouched
    expect(res.code).toContain('<span id="ignored">{/* @render-ignore */ order.total}</span>');
    // Logical && branch descent
    expect(res.code).toContain(
      '<span id="and">{show && <__rl_AutoRender brand="Currency" value={order.total} />}</span>',
    );
    // Conditional ?: branch descent
    expect(res.code).toContain(
      '<span id="ternary">{show ? <__rl_AutoRender brand="Currency" value={order.total} /> : null}</span>',
    );
    // Conditional ?: preserves raw() on true branch and transforms false branch
    expect(res.code).toContain(
      '<span id="ternary-raw">{isDebug ? raw(order.total) : <__rl_AutoRender brand="Currency" value={order.total} />}</span>',
    );
    // Mixed union skipped with warning diagnostic
    expect(res.code).toContain('<span id="mixed">{order.mixed}</span>');
    expect(res.diagnostics.some((d) => d.code === "RL_MIXED_BRAND_UNION")).toBe(true);
    // Arrays skipped in v1
    expect(res.code).toContain('<span id="arr">{order.items}</span>');
    // Template literal emits warning
    expect(res.diagnostics.some((d) => d.code === "RL_BRAND_IN_TEMPLATE_LITERAL")).toBe(true);
  });

  it("transforms explicit inject(token), auto inject<T>(), tokenOf<T>(), and enforces safety guards", async () => {
    const filePath = path.join(tmp.root, "src/prop-di.tsx");
    const source = fs.readFileSync(filePath, "utf8");
    const ctx = await manager.getOrCreateProject(tmp.tsconfigPath);

    const res = await transformFile({
      filePath,
      source,
      projectManager: manager,
      projectContext: ctx,
      enableBrandedRender: false,
    });

    expect(res.changed).toBe(true);
    // Directive prologue preserved
    expect(res.code.startsWith('"use client";\nimport ')).toBe(true);

    // Explicit token component rewritten with hoisted optional container lookup
    expect(res.code).toContain("__rl_useDIContainerOptional()");
    expect(res.code).toContain("__rl_resolve(__rl_container, PaymentToken, __rl_providerName)");

    // Concise arrow function promoted to block body with auto token
    expect(res.code).toContain(
      "export const AutoCheckout = (__rl_props: { payments?: PaymentService }) => {",
    );
    expect(res.code).toContain('__rl_createAutoToken("__di:v1:');

    // tokenOf<PaymentService>() emits canonical versioned token matching inject<PaymentService>()
    const tokenMatches = res.code.match(/__di:v1:[a-f0-9]+:[a-f0-9]+/g) ?? [];
    expect(tokenMatches.length).toBeGreaterThanOrEqual(2);
    expect(new Set(tokenMatches).size).toBe(1);

    // Unsupported generic & primitive tokens diagnosed
    const unsupported = res.diagnostics.filter((d) => d.code === "RL_AUTO_TOKEN_UNSUPPORTED_TYPE");
    expect(unsupported.length).toBe(2);

    // TDZ shadow guard
    expect(res.diagnostics.some((d) => d.code === "RL_DI_TDZ_SHADOW")).toBe(true);
    // var collision guard
    expect(res.diagnostics.some((d) => d.code === "RL_DI_VAR_COLLISION")).toBe(true);
    // Async component rejected
    expect(res.diagnostics.some((d) => d.code === "RL_DI_ASYNC_COMPONENT")).toBe(true);
  });

  it("coalesces concurrent snapshot updates and handles sourceFile.text divergence overlay", async () => {
    const filePath = path.join(tmp.root, "src/diverged.tsx");
    const ctx = await manager.getOrCreateProject(tmp.tsconfigPath);

    // Queue multiple notifications simultaneously and acquire concurrent leases
    manager.queueNotification(ctx, { filePath, kind: "change" });
    const [leaseA, leaseB] = await Promise.all([
      manager.acquireLease(ctx),
      manager.acquireLease(ctx),
    ]);
    expect(leaseA.generation).toBe(leaseB.generation);
    await leaseA.release();
    await leaseB.release();

    // Source text divergence guard triggers overlay
    const modifiedSource = `export const x = 42;\n`;
    const matched = await manager.acquireMatchingLease(ctx, filePath, modifiedSource);
    try {
      expect(matched.overlaid).toBe(true);
      expect(matched.sourceFile?.text).toBe(modifiedSource);
    } finally {
      await matched.lease.release();
    }
  });
});
