import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { BrandName, RenderBrandMap } from "@render-layer/core";

export type BrandRenderer<K extends BrandName = BrandName> = (
  value: RenderBrandMap[K],
) => ReactNode;

export type BrandRendererMap = {
  [K in BrandName]?: BrandRenderer<K>;
};

export interface RenderContextValue {
  readonly renderers: BrandRendererMap;
  readonly fallbackEmpty: ReactNode;
}

const defaultContextValue: RenderContextValue = {
  renderers: {},
  fallbackEmpty: null,
};

const RenderContext = createContext<RenderContextValue>(defaultContextValue);

export interface RenderProviderProps {
  renderers?: BrandRendererMap;
  /**
   * Rendered when a branded value is `null` or `undefined`.
   * Defaults to `null` (standard React semantics).
   */
  fallbackEmpty?: ReactNode;
  children: ReactNode;
}

export function RenderProvider({
  renderers,
  fallbackEmpty,
  children,
}: RenderProviderProps) {
  const parent = useContext(RenderContext);

  const value = useMemo<RenderContextValue>(
    () => ({
      renderers: renderers ? { ...parent.renderers, ...renderers } : parent.renderers,
      fallbackEmpty: fallbackEmpty !== undefined ? fallbackEmpty : parent.fallbackEmpty,
    }),
    [parent.renderers, parent.fallbackEmpty, renderers, fallbackEmpty],
  );

  return <RenderContext.Provider value={value}>{children}</RenderContext.Provider>;
}

export function useRenderContext(): RenderContextValue {
  return useContext(RenderContext);
}
