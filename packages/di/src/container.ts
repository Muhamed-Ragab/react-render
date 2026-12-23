import { formatTokenLabel, type InjectionToken } from "@render-layer/core";
import {
  CircularDependencyError,
  DIError,
  DisposedContainerError,
  MissingBindingError,
  MissingProviderError,
} from "./errors.js";
import { DisposalRegistry } from "./lifecycle.js";

export type ServiceScope = "singleton" | "scoped" | "transient";

export type ServiceBinding<T> =
  | {
      useValue: T;
      scope?: "singleton" | "scoped";
    }
  | {
      useFactory: (container: DIContainer) => T;
      scope?: ServiceScope;
    }
  | {
      useClass: new () => T;
      scope?: ServiceScope;
    };

export interface DIContainerOptions {
  name?: string;
  parent?: DIContainer;
  /** Policy when resolving a `transient` binding during React render. Defaults to "warn". */
  transientInRender?: "warn" | "error" | "allow";
}

interface StoredBinding {
  readonly token: InjectionToken<unknown>;
  readonly binding: ServiceBinding<unknown>;
  readonly scope: ServiceScope;
}

export class DIContainer implements Disposable, AsyncDisposable {
  readonly name: string | undefined;
  readonly parent: DIContainer | undefined;
  readonly transientInRender: "warn" | "error" | "allow";

  private readonly bindings = new Map<string, StoredBinding>();
  private readonly instances = new Map<string, unknown>();
  private readonly disposals = new DisposalRegistry();
  private readonly resolvingStack: string[] = [];

  constructor(options?: DIContainerOptions) {
    this.name = options?.name;
    this.parent = options?.parent;
    this.transientInRender = options?.transientInRender ?? options?.parent?.transientInRender ?? "warn";
  }

  get isDisposed(): boolean {
    return this.disposals.isDisposed;
  }

  bind<T>(token: InjectionToken<T>, binding: ServiceBinding<T>): this {
    this.assertAlive();
    const defaultScope: ServiceScope = "useValue" in binding ? "singleton" : "singleton";
    const scope = binding.scope ?? defaultScope;
    this.bindings.set(token.id, {
      token: token as InjectionToken<unknown>,
      binding: binding as ServiceBinding<unknown>,
      scope,
    });
    this.instances.delete(token.id);
    return this;
  }

  has(token: InjectionToken<unknown>): boolean {
    if (this.bindings.has(token.id)) return true;
    return this.parent ? this.parent.has(token) : false;
  }

  createScope(name?: string): DIContainer {
    this.assertAlive();
    return new DIContainer({
      name: name ?? (this.name ? `${this.name}:scope` : "scope"),
      parent: this,
      transientInRender: this.transientInRender,
    });
  }

  onDispose(callback: () => void | Promise<void>): void {
    this.assertAlive();
    this.disposals.register(callback);
  }

  resolve<T>(token: InjectionToken<T>, contextName?: string): T {
    return this.internalResolve(token, contextName ?? this.name, []);
  }

  /**
   * Used by compiler-emitted code inside React components.
   * Guards against resolving `transient` bindings during render.
   */
  resolveInRender<T>(
    token: InjectionToken<T>,
    options?: { providerName?: string; transientPolicy?: "warn" | "error" | "allow" },
  ): T {
    this.assertAlive();
    const found = this.findBinding(token.id);
    if (found && found.stored.scope === "transient") {
      const policy = options?.transientPolicy ?? this.transientInRender;
      const label = formatTokenLabel(token);
      if (policy === "error") {
        throw new DIError(
          "DI_TRANSIENT_IN_RENDER",
          `Cannot resolve transient binding "${label}" during React render. ` +
            `Use "singleton" or "scoped" lifetime for React-injected services.`,
          { tokenLabel: label, providerName: options?.providerName ?? this.name },
        );
      }
      if (policy === "warn") {
        console.warn(
          `[render-layer/di] Resolving transient binding "${label}" during React render creates a new instance on every re-render. ` +
            `Prefer "singleton" or "scoped" scope.`,
        );
      }
    }
    return this.resolve(token, options?.providerName ?? this.name);
  }

  async dispose(): Promise<void> {
    this.instances.clear();
    await this.disposals.disposeAll();
  }

  [Symbol.dispose](): void {
    this.instances.clear();
    this.disposals.disposeSync();
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.dispose();
  }

  private assertAlive(): void {
    if (this.disposals.isDisposed) {
      throw new DisposedContainerError(this.name);
    }
  }

  private findBinding(
    tokenId: string,
  ): { owner: DIContainer; stored: StoredBinding } | undefined {
    const local = this.bindings.get(tokenId);
    if (local) return { owner: this, stored: local };
    return this.parent?.findBinding(tokenId);
  }

  private internalResolve<T>(
    token: InjectionToken<T>,
    providerName: string | undefined,
    stack: string[],
  ): T {
    this.assertAlive();
    const label = formatTokenLabel(token);
    const cycleStart = stack.indexOf(label);
    if (cycleStart !== -1) {
      throw new CircularDependencyError([...stack.slice(cycleStart), label], providerName);
    }

    const found = this.findBinding(token.id);
    if (!found) {
      throw new MissingBindingError(token, providerName);
    }

    const { owner, stored } = found;
    const cacheTarget = stored.scope === "singleton" ? owner : this;

    if (stored.scope !== "transient" && cacheTarget.instances.has(token.id)) {
      return cacheTarget.instances.get(token.id) as T;
    }

    const nextStack = [...stack, label];
    const binding = stored.binding;
    let instance: unknown;

    if ("useValue" in binding) {
      instance = binding.useValue;
    } else if ("useFactory" in binding) {
      const factoryScope = this.createTrackingProxy(nextStack, providerName);
      instance = binding.useFactory(factoryScope);
    } else {
      instance = new binding.useClass();
    }

    if (stored.scope !== "transient") {
      cacheTarget.instances.set(token.id, instance);
      cacheTarget.disposals.trackInstance(instance);
    }

    return instance as T;
  }

  private createTrackingProxy(stack: string[], providerName: string | undefined): DIContainer {
    const self = this;
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop === "resolve") {
          return <T>(depToken: InjectionToken<T>) =>
            self.internalResolve(depToken, providerName, stack);
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }
}

export function createContainer(options?: DIContainerOptions): DIContainer {
  return new DIContainer(options);
}

/**
 * Compiler target helper: resolves `token` from an optional container,
 * throwing `MissingProviderError` if `container` is null/undefined.
 */
export function resolveFromOptionalContainer<T>(
  container: DIContainer | null | undefined,
  token: InjectionToken<T>,
  providerName?: string,
): T {
  if (!container) {
    throw new MissingProviderError(token);
  }
  return container.resolveInRender(token, { providerName });
}
