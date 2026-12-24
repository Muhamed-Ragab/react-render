# `@render-layer/core`

Zero-runtime-dependency brand types, escape hatches, and injection token primitives for React Render Layer.

## Install

```bash
bun add @render-layer/core
```

## Usage

```ts
import { brandAs, createToken, raw, type Branded, type Unbrand } from "@render-layer/core";

const price: Branded<number, "Currency"> = brandAs<"Currency">(129.99);
const plain: number = raw(price); // 129.99 (Unbrand<Branded<number, "Currency">> = number)

interface PaymentService {
  charge(amount: number): void;
}
export const PaymentServiceToken = createToken<PaymentService>("PaymentService");
```

## Exports

- `@render-layer/core` — `brandAs`, `raw`, `createToken`, `createAutoToken`, `formatTokenLabel`, `isInjectionToken`, types
- `@render-layer/core/brand` — brand primitives only
- `@render-layer/core/tokens` — injection token primitives only

## Docs

See the main repository for full documentation and examples:
https://github.com/Muhamed-Ragab/react-render
