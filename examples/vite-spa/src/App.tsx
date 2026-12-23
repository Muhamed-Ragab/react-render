import { brandAs, createToken, raw, type Branded } from "@render-layer/core";
import { inject } from "@render-layer/di";

export interface PaymentService {
  charge(amount: number): void;
}

export interface AnalyticsService {
  track(event: string): void;
}

export const PaymentServiceToken = createToken<PaymentService>("PaymentService");

interface OrderSummaryProps {
  total: Branded<number, "Currency">;
  discount: Branded<number, "Percentage">;
  createdAt: Branded<string, "ISODate">;
  showDiscount: boolean;
  payments?: PaymentService;
  analytics?: AnalyticsService;
}

function OrderSummary({
  total,
  discount,
  createdAt,
  showDiscount,
  payments = inject(PaymentServiceToken),
  analytics = inject<AnalyticsService>(),
}: OrderSummaryProps) {
  return (
    <section>
      <h2>Order Summary</h2>
      <p>Total: {total}</p>
      <p>Raw Total: {raw(total)}</p>
      <p>Discount: {showDiscount ? discount : null}</p>
      <p>Placed: {createdAt}</p>
      <button
        onClick={() => {
          analytics.track("checkout_clicked");
          payments.charge(total);
        }}
      >
        Pay Now
      </button>
    </section>
  );
}

export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
      <h1>React Render Layer &amp; Compile-Time DI</h1>
      <OrderSummary
        total={brandAs<"Currency">(129.99)}
        discount={brandAs<"Percentage">(0.15)}
        createdAt={brandAs<"ISODate">("2026-12-23T12:00:00.000Z")}
        showDiscount
      />
    </main>
  );
}
