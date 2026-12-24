import type { JsxTagName } from "./jsx-tags.js";

export type RuleAction =
  | {
      kind: "replaceJsxChild";
      /** Name of the wrapper component (e.g. "MaskedEmail") */
      component: string;
      /** Import specifier providing the component */
      from: string;
      /** Prop name receiving the matched expression (defaults to "value") */
      valueProp?: string;
    }
  | {
      kind: "wrapExpression";
      callee: string;
      from: string;
    }
  | {
      kind: "wrapJsxComponent";
      component: string;
      from: string;
    }
  | {
      kind: "replaceJsxTag";
      component: string;
      from: string;
    }
  | {
      kind: "wrapCallResult";
      callee: string;
      from: string;
    };

export interface RuleMatcher {
  /** Symbol name to match */
  symbol?: string;
  /** Package name or module specifier that must declare the matched symbol */
  fromPackage?: string;
  /** Optional branded type name to match in JSX child position */
  brand?: string;
  /** Optional JSX element tag name to match (autocompletes HTML/SVG tags and allows custom components) */
  jsxTag?: JsxTagName;
  /** Optional function call name to match */
  callName?: string;
}

export interface CompilerRule {
  id: string;
  description?: string;
  /**
   * File path regex filter matched against POSIX-normalized paths.
   * Stateful flags (`g` or `y`) are rejected at config validation time.
   */
  files?: RegExp;
  match: RuleMatcher;
  action: RuleAction;
  /** Lower numbers run first when inserting at the same position. */
  priority?: number;
}

export interface CompilerConfig {
  rules?: CompilerRule[];
  diagnostics?: {
    mixedBrandUnion?: "error" | "warn" | "off";
    templateLiteralBrand?: "warn" | "error" | "off";
    transientInRender?: "warn" | "error" | "off";
  };
}

export function validateRuleConfig(config: CompilerConfig): string[] {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  for (const rule of config.rules ?? []) {
    if (!rule.id || !rule.id.trim()) {
      errors.push("Compiler rule must have a non-empty `id`.");
    } else if (seenIds.has(rule.id)) {
      errors.push(`Duplicate compiler rule id: "${rule.id}".`);
    } else {
      seenIds.add(rule.id);
    }
    if (rule.files) {
      if (rule.files.global || rule.files.sticky) {
        errors.push(
          `Rule "${rule.id}" uses stateful regex flag(s) (${rule.files.flags}). Remove 'g' and 'y' from \`files\`.`,
        );
      }
    }
    const m = rule.match;
    if (!m.symbol && !m.brand && !m.jsxTag && !m.callName) {
      errors.push(
        `Rule "${rule.id}" must specify at least one matcher field (symbol, brand, jsxTag, or callName).`,
      );
    }
  }
  return errors;
}

export function defineCompilerConfig(config: CompilerConfig): CompilerConfig {
  const errors = validateRuleConfig(config);
  if (errors.length > 0) {
    throw new Error(`Invalid render-layer compiler config:\n- ${errors.join("\n- ")}`);
  }
  return config;
}
