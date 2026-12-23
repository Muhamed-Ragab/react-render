import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProjectManager, transformFile } from "../../packages/kernel/src/index.js";
import { defineCompilerConfig } from "../../packages/rules/src/index.js";

describe("Phase 5 custom rules engine (TS 7.1)", () => {
  let root: string;
  let tsconfigPath: string;
  let manager: ProjectManager;

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "rl-rules-test-"));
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
        },
        include: ["src/**/*.tsx"],
      }),
    );
    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "src/App.tsx"),
      `function Secret() { return <span>top-secret</span>; }
function fetchPrice() { return 100; }
export function View({ email }: { email: string }) {
  const price = fetchPrice();
  return (
    <div>
      <span>{email}</span>
      <Secret />
      <p>{price}</p>
    </div>
  );
}
`,
    );
    fs.writeFileSync(
      path.join(root, "src/HtmlElements.tsx"),
      `export function Form({ onClick }: { onClick: () => void }) {
  return (
    <div>
      <button type="button" onClick={onClick}>Save</button>
      <input type="text" placeholder="Name" />
    </div>
  );
}
`,
    );
    fs.writeFileSync(
      path.join(root, "src/AppButton.tsx"),
      `export function AppButton(props: any) {
  return <button {...props} />;
}
`,
    );
    manager = new ProjectManager();
  });

  afterAll(async () => {
    await manager.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("applies replaceJsxChild, wrapJsxComponent, and wrapCallResult rules cleanly", async () => {
    const filePath = path.join(root, "src/App.tsx");
    const source = fs.readFileSync(filePath, "utf8");
    const ctx = await manager.getOrCreateProject(tsconfigPath);

    const config = defineCompilerConfig({
      rules: [
        {
          id: "mask-email",
          files: /\.tsx$/,
          match: { symbol: "email" },
          action: {
            kind: "replaceJsxChild",
            component: "MaskedEmail",
            from: "@acme/ui",
            valueProp: "address",
          },
        },
        {
          id: "guard-secret",
          match: { jsxTag: "Secret" },
          action: {
            kind: "wrapJsxComponent",
            component: "AuditBoundary",
            from: "@acme/security",
          },
        },
        {
          id: "track-price",
          match: { callName: "fetchPrice" },
          action: {
            kind: "wrapCallResult",
            callee: "recordMetric",
            from: "@acme/metrics",
          },
        },
      ],
    });

    const res = await transformFile({
      filePath,
      source,
      projectManager: manager,
      projectContext: ctx,
      config,
      enableBrandedRender: false,
      enablePropDI: false,
      enableRules: true,
    });

    expect(res.changed).toBe(true);
    expect(res.diagnostics).toHaveLength(0);
    expect(res.code).toContain("<__rl_MaskedEmail address={email} />");
    expect(res.code).toContain("<__rl_AuditBoundary><Secret /></__rl_AuditBoundary>");
    expect(res.code).toContain("const price = __rl_recordMetric(fetchPrice());");
    expect(res.code).toContain('import { MaskedEmail as __rl_MaskedEmail } from "@acme/ui";');
    expect(res.code).toContain(
      'import { AuditBoundary as __rl_AuditBoundary } from "@acme/security";',
    );
    expect(res.code).toContain(
      'import { recordMetric as __rl_recordMetric } from "@acme/metrics";',
    );
  });

  it("replaces HTML intrinsic JSX tags with custom components via replaceJsxTag", async () => {
    const htmlFile = path.join(root, "src/HtmlElements.tsx");
    const source = fs.readFileSync(htmlFile, "utf8");
    const ctx = await manager.getOrCreateProject(tsconfigPath);

    const config = defineCompilerConfig({
      rules: [
        {
          id: "replace-button",
          files: /HtmlElements\.tsx$/,
          match: { jsxTag: "button" },
          action: {
            kind: "replaceJsxTag",
            component: "Button",
            from: "@acme/ui",
          },
        },
        {
          id: "replace-input",
          files: /HtmlElements\.tsx$/,
          match: { jsxTag: "input" },
          action: {
            kind: "replaceJsxTag",
            component: "TextField",
            from: "@acme/ui",
          },
        },
      ],
    });

    const res = await transformFile({
      filePath: htmlFile,
      source,
      projectManager: manager,
      projectContext: ctx,
      config,
      enableBrandedRender: false,
      enablePropDI: false,
      enableRules: true,
    });

    expect(res.changed).toBe(true);
    expect(res.diagnostics).toHaveLength(0);
    expect(res.code).toContain('<__rl_Button type="button" onClick={onClick}>Save</__rl_Button>');
    expect(res.code).toContain('<__rl_TextField type="text" placeholder="Name" />');
    expect(res.code).toContain(
      'import { Button as __rl_Button, TextField as __rl_TextField } from "@acme/ui";',
    );
  });

  it("automatically skips replacing tags inside the target component file to avoid recursion", async () => {
    const buttonFile = path.join(root, "src/AppButton.tsx");
    const source = fs.readFileSync(buttonFile, "utf8");
    const ctx = await manager.getOrCreateProject(tsconfigPath);

    const config = defineCompilerConfig({
      rules: [
        {
          id: "replace-button-self",
          match: { jsxTag: "button" },
          action: {
            kind: "replaceJsxTag",
            component: "AppButton",
            from: "./AppButton.js",
          },
        },
      ],
    });

    const res = await transformFile({
      filePath: buttonFile,
      source,
      projectManager: manager,
      projectContext: ctx,
      config,
      enableBrandedRender: false,
      enablePropDI: false,
      enableRules: true,
    });

    expect(res.changed).toBe(false);
    expect(res.code).toContain("<button {...props} />");
  });
});
