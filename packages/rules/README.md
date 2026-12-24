# `@render-layer/rules`

Typed compiler rule definitions and configuration validation for React Render Layer.

## Key Exports

- **`defineCompilerConfig()`** — validates and returns a typed `CompilerConfig`.
- **`validateRuleConfig()`** — checks for empty/duplicate rule IDs, stateful regex flags (`g`/`y`) on `files`, and missing matcher fields.
- **`CompilerRule`, `RuleMatcher`, `RuleAction`** — types for defining transform rules.
- **`HtmlTagName`, `SvgTagName`, `JsxIntrinsicTag`, `JsxTagName`** — dynamic JSX tag name types derived from TypeScript's `HTMLElementTagNameMap` and `SVGElementTagNameMap`, plus `(string & {})` for custom React component names.

## Supported Rule Actions

- `replaceJsxTag` — replace a JSX tag with a custom component.
- `wrapJsxComponent` — wrap a JSX element with another component.
- `replaceJsxChild` — replace a matched `{expr}` child with a component.
- `wrapExpression` — wrap a matched `{expr}` child in a function call.
- `wrapCallResult` — wrap a matched function call expression.
