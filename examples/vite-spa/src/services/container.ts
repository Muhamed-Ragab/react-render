import { createContainer, tokenOf, type DIContainer } from "@render-layer/di";
import type { AnalyticsService } from "../types/analytics.js";
import type { EventLogger } from "../types/event-logger.js";
import type { NotificationService } from "../types/notification.js";
import type { PaymentService } from "../types/payment.js";
import type { ReceiptIdGenerator } from "../types/receipt-id.js";
import { createAnalyticsService } from "./analytics.js";
import { EventLoggerToken } from "./event-logger.js";
import {
  createNotificationService,
  NotificationServiceToken,
} from "./notification.js";
import { createPaymentService, PaymentServiceToken } from "./payment.js";
import {
  ReceiptIdGeneratorToken,
  SequentialReceiptIdGenerator,
} from "./receipt-id.js";

/**
 * Composition root: wires concrete service implementations against
 * abstract contracts without embedding business logic.
 */
export function createAppContainer(logger: EventLogger): DIContainer {
  const container = createContainer({ name: "vite-spa-root" });

  container.bind<EventLogger>(EventLoggerToken, { useValue: logger });
  container.bind<PaymentService>(PaymentServiceToken, {
    useValue: createPaymentService(logger),
  });
  container.bind<NotificationService>(NotificationServiceToken, {
    useValue: createNotificationService(logger),
  });
  container.bind<AnalyticsService>(tokenOf<AnalyticsService>(), {
    useValue: createAnalyticsService(logger),
  });
  container.bind<ReceiptIdGenerator>(ReceiptIdGeneratorToken, {
    useClass: SequentialReceiptIdGenerator,
    scope: "singleton",
  });

  return container;
}
