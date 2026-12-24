# `@render-layer/di`

Lightweight dependency injection container with `singleton`, `scoped`, and `transient` lifetimes, disposal, cycle diagnostics, and compile-time `inject()` / `tokenOf()` macro stubs.

## Install

```bash
bun add @render-layer/core @render-layer/di
```

## Usage

```ts
import { createToken } from "@render-layer/core";
import { createContainer, inject, tokenOf } from "@render-layer/di";

interface PaymentService {
  charge(amount: number): void;
}
const PaymentServiceToken = createToken<PaymentService>("PaymentService");

const container = createContainer({ name: "app-root" });
container.bind<PaymentService>(PaymentServiceToken, {
  useValue: { charge: (amount) => console.log(`Charged $${amount}`) },
});

// With @render-layer/unplugin, default props are compiled to useInject():
function CheckoutButton({ payments = inject(PaymentServiceToken) }: { payments?: PaymentService }) {
  return <button onClick={() => payments.charge(49.99)}>Pay</button>;
}
```

## Exports

- `@render-layer/di` — `createContainer`, `DIContainer`, `inject`, `tokenOf`, errors, lifecycle helpers
- `@render-layer/di/container`
- `@render-layer/di/errors`
- `@render-layer/di/macros`
- `@render-layer/di/lifecycle`

## Docs

See the main repository for full documentation and examples:
https://github.com/Muhamed-Ragab/react-render
