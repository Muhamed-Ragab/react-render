import { SafeTime } from "@render-layer/react";

/**
 * Branded-value renderers registered once at the app boundary.
 * Extend this map to support new BrandName entries without modifying App.
 */
export const appRenderers = {
  Currency: (value: number) => <strong>${value.toFixed(2)}</strong>,
  Percentage: (value: number) => <span>{(value * 100).toFixed(1)}%</span>,
  ISODate: (value: string) => <SafeTime value={value} timeZone="UTC" />,
};
