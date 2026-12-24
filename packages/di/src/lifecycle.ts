export type DisposableCallback = () => void | Promise<void>;

export interface DisposableInstance {
  dispose?: () => void | Promise<void>;
  [Symbol.dispose]?: () => void;
  [Symbol.asyncDispose]?: () => Promise<void>;
}

/**
 * Tracks disposal callbacks and disposable instances for a DI container scope,
 * executing them in LIFO order when disposed.
 */
export class DisposalRegistry {
  private readonly callbacks: DisposableCallback[] = [];
  private disposed = false;

  /** Whether this registry has already been disposed. */
  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Registers a cleanup callback to invoke on disposal. Throws if already disposed. */
  register(callback: DisposableCallback): void {
    if (this.disposed) {
      throw new Error("Cannot register disposer on an already-disposed registry.");
    }
    this.callbacks.push(callback);
  }

  /** Registers an object's `Symbol.asyncDispose`, `Symbol.dispose`, or `dispose` method if present. */
  trackInstance(instance: unknown): void {
    if (typeof instance !== "object" || instance === null) return;
    const candidate = instance as DisposableInstance;
    if (typeof candidate[Symbol.asyncDispose] === "function") {
      this.register(() => candidate[Symbol.asyncDispose]!());
    } else if (typeof candidate[Symbol.dispose] === "function") {
      this.register(() => candidate[Symbol.dispose]!());
    } else if (typeof candidate.dispose === "function") {
      this.register(() => candidate.dispose!());
    }
  }

  /** Asynchronously runs all registered disposers in reverse order, rethrowing any collected errors. */
  async disposeAll(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    const errors: unknown[] = [];
    for (let i = this.callbacks.length - 1; i >= 0; i--) {
      try {
        await this.callbacks[i]!();
      } catch (err) {
        errors.push(err);
      }
    }
    this.callbacks.length = 0;
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, "Multiple errors occurred while disposing DI container.");
    }
  }

  /** Synchronously runs all registered disposers in reverse order, swallowing returned promise rejections. */
  disposeSync(): void {
    if (this.disposed) return;
    this.disposed = true;
    const errors: unknown[] = [];
    for (let i = this.callbacks.length - 1; i >= 0; i--) {
      try {
        const result = this.callbacks[i]!();
        if (result instanceof Promise) {
          result.catch(() => {});
        }
      } catch (err) {
        errors.push(err);
      }
    }
    this.callbacks.length = 0;
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, "Multiple errors occurred while disposing DI container.");
    }
  }
}
