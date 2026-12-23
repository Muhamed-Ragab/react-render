import { useContext } from "react";
import type { InjectionToken } from "@render-layer/core";
import { MissingProviderError, type DIContainer } from "@render-layer/di";
import { DIContext } from "./DIProvider.js";

/**
 * Compiler-target hook hoisted unconditionally to the top of transformed components.
 * Returns `null` when no `<DIProvider>` is present so callers can supply explicit mock
 * props in unit tests without needing a provider wrapper.
 */
export function useDIContainerOptional(): DIContainer | null {
  return useContext(DIContext)?.container ?? null;
}

/**
 * Returns the nearest `<DIProvider>` container debug name if present.
 */
export function useDIProviderNameOptional(): string | undefined {
  return useContext(DIContext)?.providerName;
}

/**
 * Explicit DI hook for custom hooks and components that prefer hook-based injection.
 */
export function useInject<T>(token: InjectionToken<T>): T {
  const ctx = useContext(DIContext);
  if (!ctx) {
    throw new MissingProviderError(token);
  }
  return ctx.container.resolveInRender(token, { providerName: ctx.providerName });
}
