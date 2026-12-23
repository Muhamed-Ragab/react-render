export interface ReceiptIdGenerator {
  next(orderId: string): string;
}
