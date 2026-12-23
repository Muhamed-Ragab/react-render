import { createContext, useMemo, type ReactNode } from "react";
import type { DIContainer } from "@render-layer/di";

export interface DIContextValue {
  readonly container: DIContainer;
  readonly providerName?: string;
}

export const DIContext = createContext<DIContextValue | null>(null);

export interface DIProviderProps {
  container: DIContainer;
  /** Optional debug name shown in missing-binding / cycle error messages. */
  name?: string;
  children: ReactNode;
}

export function DIProvider({ container, name, children }: DIProviderProps) {
  const value = useMemo<DIContextValue>(
    () => ({
      container,
      providerName: name ?? container.name,
    }),
    [container, name],
  );

  return <DIContext.Provider value={value}>{children}</DIContext.Provider>;
}

DIProvider.displayName = "DIProvider";
