import { formatTokenLabel, type InjectionToken } from "@render-layer/core";

/** Base error class for all dependency injection failures with a structured error code. */
export class DIError extends Error {
  readonly code: string;
  readonly tokenLabel?: string;
  readonly providerName?: string;

  /** Creates a `DIError` with a machine-readable code and optional token/provider context. */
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

/** Thrown when a component resolves a token with no ancestor `<DIProvider>` in the tree. */
export class MissingProviderError extends DIError {
  /** Creates a `MissingProviderError` for the given injection token. */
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

/** Thrown when resolving a token that has no registered binding in the container hierarchy. */
export class MissingBindingError extends DIError {
  /** Creates a `MissingBindingError` for the token and optional provider name. */
  constructor(token: InjectionToken<unknown>, providerName?: string) {
    const label = formatTokenLabel(token);
    const ctx = providerName ? ` in <DIProvider name="${providerName}">` : "";
    super("DI_MISSING_BINDING", `No binding registered for token "${label}"${ctx}.`, {
      tokenLabel: label,
      providerName,
    });
    this.name = "MissingBindingError";
  }
}

/** Thrown when resolving a dependency graph that contains a circular reference. */
export class CircularDependencyError extends DIError {
  readonly cycle: readonly string[];

  /** Creates a `CircularDependencyError` recording the ordered dependency cycle. */
  constructor(cycle: readonly string[], providerName?: string) {
    const chain = cycle.join(" -> ");
    const ctx = providerName ? ` in <DIProvider name="${providerName}">` : "";
    super("DI_CIRCULAR_DEPENDENCY", `Circular dependency detected${ctx}: ${chain}`, {
      tokenLabel: cycle[cycle.length - 1],
      providerName,
    });
    this.name = "CircularDependencyError";
    this.cycle = cycle;
  }
}

/** Thrown when an operation is attempted on a container that has already been disposed. */
export class DisposedContainerError extends DIError {
  /** Creates a `DisposedContainerError` for the optional provider name. */
  constructor(providerName?: string) {
    const ctx = providerName ? ` ("${providerName}")` : "";
    super("DI_CONTAINER_DISPOSED", `Cannot use DI container${ctx} after it has been disposed.`, {
      providerName,
    });
    this.name = "DisposedContainerError";
  }
}

/** Thrown when a compile-time DI macro (`inject` or `tokenOf`) is executed without compilation. */
export class UncompiledMacroError extends DIError {
  /** Creates an `UncompiledMacroError` identifying the uncompiled macro name. */
  constructor(macroName: "inject" | "tokenOf") {
    super(
      "DI_UNCOMPILED_MACRO",
      `Runtime call to ${macroName}() reached without compilation. ` +
        `Ensure the @render-layer/unplugin compiler plugin is configured for this environment (including test runners).`,
    );
    this.name = "UncompiledMacroError";
  }
}
