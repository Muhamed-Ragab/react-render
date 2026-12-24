export type HtmlTagName = keyof HTMLElementTagNameMap;

export type SvgTagName = keyof SVGElementTagNameMap;

export type JsxIntrinsicTag = HtmlTagName | SvgTagName;

/**
 * Autocompletes standard HTML/SVG intrinsic tag names from TypeScript's DOM lib
 * while still allowing custom React component names (e.g. `"AppButton"`).
 */
export type JsxTagName = JsxIntrinsicTag | (string & {});
