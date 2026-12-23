import type { Order } from "../types/order.js";

export interface OrderListProps {
  orders: Order[];
  selectedOrderId: string;
  onSelect: (orderId: string) => void;
}

const STATUS_COLORS: Record<Order["status"], string> = {
  pending: "#b45309",
  paid: "#047857",
  shipped: "#1d4ed8",
};

export function OrderList({ orders, selectedOrderId, onSelect }: OrderListProps) {
  return (
    <aside
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "0.75rem",
      }}
    >
      <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Orders ({orders.length})</h2>
      {orders.map((order) => {
        const isSelected = order.id === selectedOrderId;
        return (
          <button
            key={order.id}
            type="button"
            onClick={() => onSelect(order.id)}
            style={{
              textAlign: "left",
              padding: "0.85rem 1rem",
              borderRadius: "8px",
              border: isSelected ? "2px solid #2563eb" : "1px solid #d1d5db",
              background: isSelected ? "#eff6ff" : "#ffffff",
              cursor: "pointer",
            }}
          >
            <div
              style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}
            >
              <strong>{order.id}</strong>
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  color: STATUS_COLORS[order.status],
                }}
              >
                {order.status}
              </span>
            </div>
            <div style={{ fontSize: "0.9rem", color: "#374151" }}>{order.customer}</div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: "0.4rem",
                fontSize: "0.85rem",
                color: "#4b5563",
              }}
            >
              <span>{order.total}</span>
              <span>{order.createdAt}</span>
            </div>
          </button>
        );
      })}
    </aside>
  );
}
