import { describe, expect, it } from "vitest";
import { defineCompilerConfig, validateRuleConfig } from "../../packages/rules/src/index.js";

describe("rules config validation", () => {
  it("accepts valid rules without stateful regex flags", () => {
    const cfg = defineCompilerConfig({
      rules: [
        {
          id: "mask-email",
          files: /\.tsx$/,
          match: { symbol: "email", fromPackage: "@acme/types" },
          action: { kind: "replaceJsxChild", component: "MaskedEmail", from: "@acme/ui" },
        },
      ],
    });
    expect(cfg.rules).toHaveLength(1);
  });

  it("rejects stateful g and y flags in files regex", () => {
    const errors = validateRuleConfig({
      rules: [
        {
          id: "bad-regex",
          files: /\.tsx$/gy,
          match: { jsxTag: "Secret" },
          action: { kind: "wrapJsxComponent", component: "Guard", from: "@acme/ui" },
        },
      ],
    });
    expect(errors.some((e) => e.includes("stateful regex flag"))).toBe(true);
  });

  it("rejects duplicate rule ids and empty matchers", () => {
    const errors = validateRuleConfig({
      rules: [
        {
          id: "dup",
          match: {},
          action: { kind: "wrapExpression", callee: "fmt", from: "@acme/fmt" },
        },
        {
          id: "dup",
          match: { callName: "getPrice" },
          action: { kind: "wrapCallResult", callee: "track", from: "@acme/obs" },
        },
      ],
    });
    expect(errors.some((e) => e.includes("Duplicate compiler rule id"))).toBe(true);
    expect(errors.some((e) => e.includes("at least one matcher field"))).toBe(true);
  });
});
