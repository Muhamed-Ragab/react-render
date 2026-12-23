import { formatTokenLabel, type InjectionToken } from "@render-layer/core";

export class DIError extends Error {
  readonly code: string;
  readonly tokenLabel?: string;
  readonly providerName?: string;

  constructor(
    code: string,
    message: string,
    options?: { tokenLabel?: string; providerName?: string },
  ) {
    super(message);
    this.name = "DIError";
    this.code = code;
    this.tokenLabel = options?.tokenLabel;
    this.providerName = options?.providerName;
  }
}

export class MissingProviderError extends DIError {
  constructor(token: InjectionToken<unknown>) {
    const label = formatTokenLabel(token);
    super(
      "DI_MISSING_PROVIDER",
      `Cannot resolve "${label}" because no <DIProvider> was found in the component tree. ` +
        `Wrap your component in <DIProvider container={container}> or pass the prop explicitly.`,
      { tokenLabel: label },
    );
    this.name = "MissingProviderError";
  }
}

export class MissingBindingError extends DIError {
  constructor(token: InjectionToken<unknown>, providerName?: string) {
    const label = formatTokenLabel(token);
    const ctx = providerName ? ` in <DIProvider name="${providerName}">` : "";
    super(
      "DI_MISSING_BINDING",
      `No binding registered for token "${label}"${ctx}.`,
      { tokenLabel: label, providerName },
    );
    this.name = "MissingBindingError";
  }
}

export class CircularDependencyError extends DIError {
  readonly cycle: readonly string[];

  constructor(cycle: readonly string[], providerName?: string) {
    const chain = cycle.join(" -> ");
    const ctx = providerName ? ` in <DIProvider name="${providerName}">` : "";
    super(
      "DI_CIRCULAR_DEPENDENCY",
      `Circular dependency detected${ctx}: ${chain}`,
      { tokenLabel: cycle[cycle.length - 1], providerName },
    );
    this.name = "CircularDependencyError";
    this.cycle = cycle;
  }
}

export class DisposedContainerError extends DIError {
  constructor(providerName?: string) {
    const ctx = providerName ? ` ("${providerName}")` : "";
    super(
      "DI_CONTAINER_DISPOSED",
      `Cannot use DI container${ctx} after it has been disposed.`,
      { providerName },
    );
    this.name = "DisposedContainerError";
  }
}

export class UncompiledMacroError extends DIError {
  constructor(macroName: "inject" | "tokenOf") {
    super(
      "DI_UNCOMPILED_MACRO",
      `Runtime call to ${macroName}() reached without compilation. ` +
        `Ensure the @render-layer/unplugin compiler plugin is configured for this environment (including test runners).`,
    );
    this.name = "UncompiledMacroError";
  }
}
