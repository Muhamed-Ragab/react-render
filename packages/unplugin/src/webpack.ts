import renderLayerUnplugin, { type RenderLayerPluginOptions } from "./core.js";

export type { RenderLayerPluginOptions };
export const webpackRenderLayer = renderLayerUnplugin.webpack;
export default webpackRenderLayer;
