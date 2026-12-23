export declare const renderBrand: unique symbol;

export interface RenderBrandMap {
  Currency: number;
  Percentage: number;
  ISODate: string;
}

export type BrandName = keyof RenderBrandMap;

export type Branded<T, K extends BrandName> = T & {
  readonly [renderBrand]: K;
};

export type Unbrand<T> = T extends { readonly [renderBrand]: BrandName }
  ? T extends string
    ? string
    : T extends number
      ? number
      : T extends boolean
        ? boolean
        : Omit<T, typeof renderBrand>
  : T;

/**
 * Compile-time escape hatch: strips the render brand so the auto-render pass
 * skips this expression and passes the raw value straight through.
 */
export function raw<T>(value: T): Unbrand<T> {
  return value as Unbrand<T>;
}

/**
 * Casts a runtime primitive into a branded render-layer value.
 */
export function brandAs<K extends BrandName>(
  value: RenderBrandMap[K],
): Branded<RenderBrandMap[K], K> {
  return value as Branded<RenderBrandMap[K], K>;
}
