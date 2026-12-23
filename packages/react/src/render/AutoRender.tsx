import type { ReactNode } from "react";
import type { BrandName, RenderBrandMap } from "@render-layer/core";
import { useRenderContext } from "./RenderProvider.js";

export interface AutoRenderProps<K extends BrandName = BrandName> {
  brand: K;
  value: RenderBrandMap[K] | null | undefined;
  fallbackEmpty?: ReactNode;
}

export function AutoRender<K extends BrandName>({
  brand,
  value,
  fallbackEmpty,
}: AutoRenderProps<K>) {
  const ctx = useRenderContext();

  if (value === null || value === undefined) {
    return <>{fallbackEmpty !== undefined ? fallbackEmpty : ctx.fallbackEmpty}</>;
  }

  const renderer = ctx.renderers[brand] as
    | ((val: RenderBrandMap[K]) => ReactNode)
    | undefined;

  if (!renderer) {
    return <>{String(value)}</>;
  }

  return <>{renderer(value)}</>;
}

AutoRender.displayName = "AutoRender";
