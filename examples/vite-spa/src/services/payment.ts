import { createToken } from "@render-layer/core";
import type { EventLogger } from "../types/event-logger.js";
import type { PaymentService } from "../types/payment.js";

export const PaymentServiceToken = createToken<PaymentService>("PaymentService");

export function createPaymentService(logger: EventLogger): PaymentService {
  return {
    charge(orderId, amount) {
      const receipt = `Charged order ${orderId} for $${amount.toFixed(2)}`;
      logger.log(`[payment] ${receipt}`);
      return receipt;
    },
  };
}
