# `@render-layer/di`

Hierarchical dependency injection container with deterministic disposal and compile-time macro stubs.

## Key Exports

- **`DIContainer` / `createContainer()`** — supports `singleton`, `scoped`, and `transient` lifetimes, parent/child scopes (`createScope()`), circular dependency detection, and `Disposable` / `AsyncDisposable` cleanup.
- **`DisposalRegistry`** — tracks cleanup callbacks and disposable instances, running them in LIFO order on disposal.
- **`inject()` / `tokenOf()`** — compile-time macro stubs rewritten by `@render-layer/kernel` during build. Calling them uncompiled throws `UncompiledMacroError`.
- **`resolveFromOptionalContainer()`** — runtime helper emitted by the compiler to resolve tokens safely from React context.
- **Error classes** — `DIError`, `MissingProviderError`, `MissingBindingError`, `CircularDependencyError`, `DisposedContainerError`, `UncompiledMacroError`.

## Usage

```ts
import { createContainer } from "@render-layer/di";

const container = createContainer({ name: "app" });
container.bind(PaymentServiceToken, { useClass: StripePaymentService, scope: "singleton" });

const payments = container.resolve(PaymentServiceToken);
```
