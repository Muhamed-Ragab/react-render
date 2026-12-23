import { createToken } from "@render-layer/core";
import type { ReceiptIdGenerator } from "../types/receipt-id.js";

export const ReceiptIdGeneratorToken =
  createToken<ReceiptIdGenerator>("ReceiptIdGenerator");

export class SequentialReceiptIdGenerator implements ReceiptIdGenerator {
  private counter = 1000;

  next(orderId: string): string {
    this.counter += 1;
    return `RCPT-${orderId}-${this.counter}`;
  }
}
