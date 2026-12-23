import renderLayerUnplugin, { type RenderLayerPluginOptions } from "./core.js";

export type { RenderLayerPluginOptions };
export const viteRenderLayer = renderLayerUnplugin.vite;
export default viteRenderLayer;
