import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProjectManager, transformFile } from "../../packages/kernel/src/index.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

describe("prop-DI component shapes (forwardRef, memo, renamed props)", () => {
  let root: string;
  let tsconfigPath: string;
  let manager: ProjectManager;

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "rl-shapes-test-"));
    tsconfigPath = path.join(root, "tsconfig.json");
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
            "@render-layer/react/di": [path.join(REPO_ROOT, "packages/react/dist/di/index.d.ts")],
          },
        },
        include: ["src/**/*.tsx"],
      }),
    );
    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "src/shapes.tsx"),
      `import { forwardRef, memo, type ForwardedRef } from "react";
import { createToken } from "@render-layer/core";
import { inject } from "@render-layer/di";

export interface Logger {
  log(msg: string): void;
}
export const LoggerToken = createToken<Logger>("Logger");

export const ForwardedButton = forwardRef(
  ({ label, logger = inject(LoggerToken) }: { label: string; logger?: Logger }, ref: ForwardedRef<HTMLButtonElement>) => {
    return <button ref={ref} onClick={() => logger.log(label)}>{label}</button>;
  },
);

export const MemoBanner = memo(
  ({ title, logger: logSvc = inject(LoggerToken) }: { title: string; logger?: Logger }) => {
    logSvc.log(title);
    return <h1>{title}</h1>;
  },
);

export function plainUtility({ logger = inject(LoggerToken) }: { logger?: Logger }) {
  return logger;
}
`,
    );
    manager = new ProjectManager();
  });

  afterAll(async () => {
    await manager.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("transforms forwardRef and memo components while rejecting lowercase utility functions", async () => {
    const filePath = path.join(root, "src/shapes.tsx");
    const source = fs.readFileSync(filePath, "utf8");
    const ctx = await manager.getOrCreateProject(tsconfigPath);

    const res = await transformFile({
      filePath,
      source,
      projectManager: manager,
      projectContext: ctx,
      enableBrandedRender: false,
      enableRules: false,
    });

    expect(res.changed).toBe(true);
    // forwardRef preserves second ref parameter
    expect(res.code).toContain(
      "(__rl_props: { label: string; logger?: Logger }, ref: ForwardedRef<HTMLButtonElement>) =>",
    );
    // memo preserves renamed destructured prop `logger: logSvc`
    expect(res.code).toContain(
      "logger: logSvc = __rl_resolve(__rl_container, LoggerToken, __rl_providerName)",
    );
    // lowercase utility function is rejected with RL_DI_UNSUPPORTED_SHAPE
    expect(res.diagnostics.some((d) => d.code === "RL_DI_UNSUPPORTED_SHAPE")).toBe(true);
  });
});
