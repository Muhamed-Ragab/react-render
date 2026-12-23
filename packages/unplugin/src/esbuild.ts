import renderLayerUnplugin, { type RenderLayerPluginOptions } from "./core.js";

export type { RenderLayerPluginOptions };
export const esbuildRenderLayer = renderLayerUnplugin.esbuild;
export default esbuildRenderLayer;
