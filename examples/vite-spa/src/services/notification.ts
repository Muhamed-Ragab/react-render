import { createToken } from "@render-layer/core";
import type { EventLogger } from "../types/event-logger.js";
import type { NotificationService } from "../types/notification.js";

export const NotificationServiceToken =
  createToken<NotificationService>("NotificationService");

export function createNotificationService(logger: EventLogger): NotificationService {
  return {
    notify(message) {
      logger.log(`[notify] ${message}`);
    },
  };
}
