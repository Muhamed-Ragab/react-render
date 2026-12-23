import renderLayerUnplugin, { type RenderLayerPluginOptions } from "./core.js";

export type { RenderLayerPluginOptions };
export const rspackRenderLayer = renderLayerUnplugin.rspack;
export default rspackRenderLayer;
