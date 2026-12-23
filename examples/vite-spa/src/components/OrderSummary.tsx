import { raw } from "@render-layer/core";
import { inject } from "@render-layer/di";
import type { AnalyticsService } from "../types/analytics.js";
import type { NotificationService } from "../types/notification.js";
import type { Order } from "../types/order.js";
import type { PaymentService } from "../types/payment.js";
import type { ReceiptIdGenerator } from "../types/receipt-id.js";
import { NotificationServiceToken } from "../services/notification.js";
import { PaymentServiceToken } from "../services/payment.js";
import { ReceiptIdGeneratorToken } from "../services/receipt-id.js";

export interface OrderSummaryProps {
  order: Order;
  showDiscount: boolean;
  onMarkPaid?: (orderId: string) => void;
  payments?: PaymentService;
  notifications?: NotificationService;
  analytics?: AnalyticsService;
  receiptIds?: ReceiptIdGenerator;
}

export function OrderSummary({
  order,
  showDiscount,
  onMarkPaid,
  payments = inject(PaymentServiceToken),
  notifications = inject(NotificationServiceToken),
  analytics = inject<AnalyticsService>(),
  receiptIds = inject(ReceiptIdGeneratorToken),
}: OrderSummaryProps) {
  const handlePay = () => {
    const receiptId = receiptIds.next(order.id);
    analytics.track("checkout_clicked", {
      orderId: order.id,
      receiptId,
      total: raw(order.total),
    });
    const receipt = payments.charge(order.id, raw(order.total));
    notifications.notify(`${receipt} (${receiptId})`);
    onMarkPaid?.(order.id);
  };

  return (
    <section
      style={{
        padding: "1.25rem",
        borderRadius: "8px",
        border: "1px solid #d1d5db",
        background: "#ffffff",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Order {order.id}</h2>
        <span style={{ fontSize: "0.85rem", color: "#6b7280" }}>Placed {order.createdAt}</span>
      </div>
      <p style={{ marginTop: "0.35rem", color: "#374151" }}>Customer: {order.customer}</p>

      <table style={{ width: "100%", borderCollapse: "collapse", margin: "1rem 0" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #e5e7eb", textAlign: "left" }}>
            <th style={{ padding: "0.4rem 0" }}>Item</th>
            <th style={{ padding: "0.4rem 0" }}>Qty</th>
            <th style={{ padding: "0.4rem 0", textAlign: "right" }}>Unit Price</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
              <td style={{ padding: "0.45rem 0" }}>{item.name}</td>
              <td style={{ padding: "0.45rem 0" }}>{item.quantity}</td>
              <td style={{ padding: "0.45rem 0", textAlign: "right" }}>{item.unitPrice}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          gap: "0.35rem 1rem",
          margin: "1rem 0",
        }}
      >
        <dt>Subtotal</dt>
        <dd style={{ margin: 0 }}>{order.subtotal}</dd>
        <dt>Discount</dt>
        <dd style={{ margin: 0 }}>{showDiscount ? order.discount : "Hidden"}</dd>
        <dt>Total</dt>
        <dd style={{ margin: 0 }}>{order.total}</dd>
        <dt>Raw Total</dt>
        <dd style={{ margin: 0 }}>{raw(order.total)}</dd>
      </dl>

      <button
        type="button"
        disabled={order.status !== "pending"}
        onClick={handlePay}
        style={{
          padding: "0.55rem 1.1rem",
          borderRadius: "6px",
          border: "none",
          background: order.status === "pending" ? "#2563eb" : "#9ca3af",
          color: "#ffffff",
          fontWeight: 600,
          cursor: order.status === "pending" ? "pointer" : "not-allowed",
        }}
      >
        {order.status === "pending" ? "Pay Now" : `Status: ${order.status}`}
      </button>
    </section>
  );
}
