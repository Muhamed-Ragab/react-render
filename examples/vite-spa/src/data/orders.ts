import { brandAs } from "@render-layer/core";
import type { Order } from "../types/order.js";

export const INITIAL_ORDERS: Order[] = [
  {
    id: "ORD-1042",
    customer: "Amina Hassan",
    status: "pending",
    subtotal: brandAs<"Currency">(152.93),
    discount: brandAs<"Percentage">(0.15),
    total: brandAs<"Currency">(129.99),
    createdAt: brandAs<"ISODate">("2026-12-23T12:00:00.000Z"),
    items: [
      {
        id: "i1",
        name: "Mechanical Keycap Set",
        quantity: 1,
        unitPrice: brandAs<"Currency">(89.0),
      },
      { id: "i2", name: "USB-C Coiled Cable", quantity: 2, unitPrice: brandAs<"Currency">(31.965) },
    ],
  },
  {
    id: "ORD-1043",
    customer: "Liam O'Connor",
    status: "paid",
    subtotal: brandAs<"Currency">(240.0),
    discount: brandAs<"Percentage">(0.1),
    total: brandAs<"Currency">(216.0),
    createdAt: brandAs<"ISODate">("2026-12-22T09:30:00.000Z"),
    items: [
      { id: "i3", name: "Ergonomic Desk Mat", quantity: 1, unitPrice: brandAs<"Currency">(60.0) },
      {
        id: "i4",
        name: "Aluminum Monitor Stand",
        quantity: 1,
        unitPrice: brandAs<"Currency">(180.0),
      },
    ],
  },
  {
    id: "ORD-1044",
    customer: "Sora Takahashi",
    status: "shipped",
    subtotal: brandAs<"Currency">(74.5),
    discount: brandAs<"Percentage">(0),
    total: brandAs<"Currency">(74.5),
    createdAt: brandAs<"ISODate">("2026-12-20T17:45:00.000Z"),
    items: [
      {
        id: "i5",
        name: "Acoustic Foam Panels (12pk)",
        quantity: 1,
        unitPrice: brandAs<"Currency">(74.5),
      },
    ],
  },
];
