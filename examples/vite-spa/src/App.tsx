import { useMemo, useState } from "react";
import { DIProvider, RenderProvider } from "@render-layer/react";
import { ActivityLog } from "./components/ActivityLog.js";
import { OrderList } from "./components/OrderList.js";
import { OrderSummary } from "./components/OrderSummary.js";
import { INITIAL_ORDERS } from "./data/orders.js";
import type { Order } from "./types/order.js";
import { appRenderers } from "./renderers.js";
import { createAppContainer } from "./services/container.js";

export function App() {
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(INITIAL_ORDERS[0]!.id);
  const [showDiscount, setShowDiscount] = useState(true);
  const [events, setEvents] = useState<string[]>([]);

  const container = useMemo(
    () =>
      createAppContainer({
        log: (entry: string) => setEvents((prev) => [entry, ...prev].slice(0, 12)),
      }),
    [],
  );

  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? orders[0]!;

  const handleMarkPaid = (orderId: string) => {
    setOrders((prev) =>
      prev.map((order) => (order.id === orderId ? { ...order, status: "paid" } : order)),
    );
  };

  return (
    <DIProvider container={container} name="AppRoot">
      <RenderProvider renderers={appRenderers}>
        <main
          style={{
            fontFamily: "system-ui, sans-serif",
            padding: "2rem",
            maxWidth: "960px",
            margin: "0 auto",
          }}
        >
          <header
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "1.5rem",
            }}
          >
            <div>
              <h1 style={{ margin: 0 }}>React Render Layer &amp; Compile-Time DI</h1>
              <p style={{ margin: "0.25rem 0 0", color: "#4b5563" }}>
                Multi-file order dashboard example
              </p>
            </div>
            <label
              style={{ display: "flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}
            >
              <input
                type="checkbox"
                checked={showDiscount}
                onChange={(e) => setShowDiscount(e.target.checked)}
              />
              Show discount
            </label>
          </header>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(260px, 320px) 1fr",
              gap: "1.5rem",
              alignItems: "start",
            }}
          >
            <OrderList
              orders={orders}
              selectedOrderId={selectedOrder.id}
              onSelect={setSelectedOrderId}
            />
            <div>
              <OrderSummary
                order={selectedOrder}
                showDiscount={showDiscount}
                onMarkPaid={handleMarkPaid}
              />
              <ActivityLog entries={events} onClear={() => setEvents([])} />
            </div>
          </div>
        </main>
      </RenderProvider>
    </DIProvider>
  );
}
