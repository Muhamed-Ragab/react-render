import type { Branded } from "@render-layer/core";

export type OrderStatus = "pending" | "paid" | "shipped";

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: Branded<number, "Currency">;
}

export interface Order {
  id: string;
  customer: string;
  status: OrderStatus;
  subtotal: Branded<number, "Currency">;
  discount: Branded<number, "Percentage">;
  total: Branded<number, "Currency">;
  createdAt: Branded<string, "ISODate">;
  items: OrderItem[];
}
