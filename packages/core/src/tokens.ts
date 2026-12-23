export type TokenKind = "explicit" | "auto";

export interface InjectionToken<T = unknown> {
  readonly __rlToken: true;
  readonly id: string;
  readonly label: string;
  readonly kind: TokenKind;
  readonly qualifier?: string;
  readonly _type?: () => T;
}

let autoIdCounter = 0;

export function createToken<T>(
  label: string,
  options?: { id?: string; qualifier?: string },
): InjectionToken<T> {
  const normalizedLabel = label.trim();
  if (!normalizedLabel) {
    throw new Error("createToken() requires a non-empty label.");
  }
  const baseId = options?.id ?? `explicit:${normalizedLabel}:${++autoIdCounter}`;
  const id = options?.qualifier ? `${baseId}@${options.qualifier}` : baseId;
  return Object.freeze({
    __rlToken: true as const,
    id,
    label: normalizedLabel,
    kind: "explicit" as const,
    ...(options?.qualifier !== undefined ? { qualifier: options.qualifier } : {}),
  });
}

export function createAutoToken<T>(
  canonicalId: string,
  label: string,
  qualifier?: string,
): InjectionToken<T> {
  const id = qualifier ? `${canonicalId}@${qualifier}` : canonicalId;
  return Object.freeze({
    __rlToken: true as const,
    id,
    label,
    kind: "auto" as const,
    ...(qualifier !== undefined ? { qualifier } : {}),
  });
}

export function isInjectionToken(value: unknown): value is InjectionToken<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as Record<string, unknown>).__rlToken === true &&
    typeof (value as Record<string, unknown>).id === "string"
  );
}

export function formatTokenLabel(token: InjectionToken<unknown>): string {
  return token.qualifier ? `${token.label} [${token.qualifier}]` : token.label;
}
