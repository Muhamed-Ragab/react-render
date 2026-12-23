import renderLayerUnplugin, { type RenderLayerPluginOptions } from "./core.js";

export type { RenderLayerPluginOptions };
export const rollupRenderLayer = renderLayerUnplugin.rollup;
export default rollupRenderLayer;
