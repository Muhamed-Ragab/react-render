import { createHash } from "node:crypto";
import {
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Symbol as TSSymbol,
  type Type,
} from "typescript/async";
import type { Identifier, Node } from "typescript/ast";

export interface BrandResolution {
  kind: "branded" | "none" | "mixed" | "unsupported";
  brand?: string;
  brands?: string[];
  reason?: string;
}

export interface AutoTokenResolution {
  ok: boolean;
  canonicalId?: string;
  label?: string;
  reason?: string;
}

const RENDER_BRAND_PROP_RE = /__@renderBrand@|\brenderBrand\b/;

/**
 * Inspects a single non-nullable type for the `@render-layer/core` `unique symbol`
 * `renderBrand` property and extracts its string literal brand name.
 */
async function extractBrandFromSingleType(checker: Checker, type: Type): Promise<string | null> {
  if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) {
    return null;
  }

  // Handle intersection types (e.g., `number & { readonly [renderBrand]: "Currency" }`)
  if (type.isIntersectionType()) {
    const members = await type.getTypes();
    for (const member of members) {
      const brand = await extractBrandFromSingleType(checker, member);
      if (brand) return brand;
    }
    return null;
  }

  if (type.isObjectType()) {
    const props = await type.getProperties();
    for (const prop of props) {
      if (
        RENDER_BRAND_PROP_RE.test(prop.name) ||
        RENDER_BRAND_PROP_RE.test(String(prop.escapedName))
      ) {
        const propType = await checker.getTypeOfSymbol(prop);
        if (propType.isStringLiteralType()) {
          return propType.value;
        }
      }
    }
  }

  return null;
}

/**
 * Resolves the render brand of a JSX child expression type.
 *
 * Rules from the design plan:
 * - Strip `null` and `undefined` from unions.
 * - Transform only when all remaining union branches share **one identical brand**.
 * - Skip mixed unions (`Currency | number`, `Currency | Percentage`), `any`, `unknown`, `never`.
 */
export async function resolveBrandForType(checker: Checker, type: Type): Promise<BrandResolution> {
  if (type.isErrorType()) {
    return { kind: "none" };
  }
  if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) {
    return { kind: "unsupported", reason: "Cannot auto-render `any`, `unknown`, or `never`." };
  }

  const nonNull = await checker.getNonNullableType(type);
  if (nonNull.flags & (TypeFlags.Never | TypeFlags.Void | TypeFlags.Null | TypeFlags.Undefined)) {
    return { kind: "none" };
  }

  // Single non-union type
  if (!nonNull.isUnionType()) {
    const brand = await extractBrandFromSingleType(checker, nonNull);
    if (!brand) return { kind: "none" };
    return { kind: "branded", brand };
  }

  // Union type: every non-nullable constituent must carry the exact same brand
  const members = await nonNull.getTypes();
  const brands = new Set<string>();
  let hasUnbranded = false;

  for (const member of members) {
    if (member.flags & (TypeFlags.Null | TypeFlags.Undefined | TypeFlags.Never)) {
      continue;
    }
    const brand = await extractBrandFromSingleType(checker, member);
    if (brand) {
      brands.add(brand);
    } else {
      hasUnbranded = true;
    }
  }

  if (brands.size === 0) {
    return { kind: "none" };
  }

  if (brands.size === 1 && !hasUnbranded) {
    return { kind: "branded", brand: Array.from(brands)[0]! };
  }

  return {
    kind: "mixed",
    brands: Array.from(brands),
    reason: hasUnbranded
      ? `Mixed union combines branded (${Array.from(brands).join(", ")}) and unbranded types.`
      : `Mixed union combines multiple brands (${Array.from(brands).join(" | ")}).`,
  };
}

/**
 * Resolves the aliased origin symbol of an identifier or expression node.
 */
export async function resolveOriginSymbol(
  checker: Checker,
  node: Node,
): Promise<TSSymbol | undefined> {
  const sym = await checker.getSymbolAtLocation(node);
  if (!sym) return undefined;
  if (!(sym.flags & SymbolFlags.Alias)) {
    return sym;
  }
  const aliased = await checker.getAliasedSymbol(sym);
  if (await checker.isUnknownSymbol(aliased)) {
    return sym;
  }
  return aliased;
}

/**
 * Checks whether a symbol's fully qualified name originates from `packageOrModule`.
 */
export async function isSymbolFromPackage(
  checker: Checker,
  symbol: TSSymbol,
  packageOrModule: string,
): Promise<boolean> {
  const fqn = await checker.getFullyQualifiedName(symbol);
  if (fqn.includes(`node_modules/${packageOrModule}/`) || fqn.includes(`/${packageOrModule}/`)) {
    return true;
  }
  if (fqn.includes(`packages/${packageOrModule.replace(/^@render-layer\//, "")}/`)) {
    return true;
  }
  if (fqn.startsWith(`"${packageOrModule}"`) || fqn.includes(`"${packageOrModule}"`)) {
    return true;
  }
  return false;
}

/**
 * Extracts a normalized package identity `(packageName, subpathWithoutExt, symbolName)`
 * when a declaration lives inside a package or workspace, or falls back to
 * `(projectId, symbolName)` for same-project declarations.
 */
export function computeCanonicalTokenId(
  projectId: string,
  fullyQualifiedName: string,
  symbolName: string,
): string {
  // Match node_modules/@scope/pkg/subpath or node_modules/pkg/subpath
  const nmMatch = fullyQualifiedName.match(/node_modules\/((?:@[^/]+\/)?[^/]+)(?:\/([^"]+))?"/);
  let identitySeed: string;
  if (nmMatch) {
    const pkgName = nmMatch[1]!;
    const subPath = (nmMatch[2] ?? "index")
      .replace(/\.d\.ts$|\.ts$|\.tsx$|\.js$/, "")
      .replace(/^(src|dist)\//, "");
    identitySeed = `pkg:${pkgName}:${subPath}:${symbolName}`;
  } else {
    // Same-project stable identity
    const cleanFqn = fullyQualifiedName
      .replace(/\\/g, "/")
      .replace(/\.d\.ts$|\.ts$|\.tsx$|\.js$/, "");
    identitySeed = `proj:${projectId}:${cleanFqn}:${symbolName}`;
  }

  const hash = createHash("sha256").update(identitySeed).digest("hex").slice(0, 12);
  return `__di:v1:${projectId}:${hash}`;
}

/**
 * Validates and resolves a Phase 4 automatic type token (`inject<T>()` / `tokenOf<T>()`).
 *
 * Accepts only named, non-generic class or interface types.
 * Rejects generics, anonymous structural types, primitives, unions, and intersections.
 */
export async function resolveAutoTokenType(
  checker: Checker,
  projectId: string,
  type: Type,
): Promise<AutoTokenResolution> {
  if (type.isErrorType()) {
    return { ok: false, reason: "Type could not be resolved." };
  }

  if (
    type.flags &
    (TypeFlags.Any |
      TypeFlags.Unknown |
      TypeFlags.Never |
      TypeFlags.Void |
      TypeFlags.String |
      TypeFlags.Number |
      TypeFlags.Boolean |
      TypeFlags.BigInt |
      TypeFlags.ESSymbol |
      TypeFlags.Literal)
  ) {
    return {
      ok: false,
      reason:
        "Primitive, literal, any, unknown, or never types cannot be used as automatic DI tokens. Use createToken<T>() instead.",
    };
  }

  if (type.isUnionType()) {
    return {
      ok: false,
      reason: "Union types cannot be used as automatic DI tokens. Use createToken<T>() instead.",
    };
  }

  if (type.isIntersectionType()) {
    return {
      ok: false,
      reason:
        "Intersection types cannot be used as automatic DI tokens. Use createToken<T>() instead.",
    };
  }

  if (!type.isClassOrInterface()) {
    return {
      ok: false,
      reason:
        "Only named, non-generic classes and interfaces are supported for automatic DI tokens. Use createToken<T>() instead.",
    };
  }

  const typeParams = await type.getLocalTypeParameters();
  if (typeParams.length > 0) {
    return {
      ok: false,
      reason:
        "Generic classes and interfaces are not supported for automatic DI tokens. Use createToken<T>() instead.",
    };
  }

  const sym = await type.getSymbol();
  if (!sym || sym.name === "__type" || sym.name === "__object") {
    return {
      ok: false,
      reason:
        "Anonymous structural types cannot be used as automatic DI tokens. Use createToken<T>() instead.",
    };
  }

  const fqn = await checker.getFullyQualifiedName(sym);
  const canonicalId = computeCanonicalTokenId(projectId, fqn, sym.name);
  return {
    ok: true,
    canonicalId,
    label: sym.name,
  };
}

/**
 * Checks if a callee identifier resolves to a named helper exported by `@render-layer/core`
 * or `@render-layer/di`.
 */
export async function isNamedHelperCall(
  checker: Checker,
  callee: Node,
  expectedName: string,
  expectedPackage: "@render-layer/core" | "@render-layer/di",
): Promise<boolean> {
  const sym = await resolveOriginSymbol(checker, callee);
  if (!sym) return false;
  if (sym.name !== expectedName) return false;
  return isSymbolFromPackage(checker, sym, expectedPackage);
}

/**
 * Convenience helper to check whether an identifier is a known symbol name.
 */
export function getIdentifierText(node: Identifier): string {
  return node.text;
}
