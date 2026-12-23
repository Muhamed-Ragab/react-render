export interface PaymentService {
  charge(orderId: string, amount: number): string;
}
