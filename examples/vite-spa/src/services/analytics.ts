import type { AnalyticsService } from "../types/analytics.js";
import type { EventLogger } from "../types/event-logger.js";

export function createAnalyticsService(logger: EventLogger): AnalyticsService {
  return {
    track(event, payload) {
      const suffix = payload ? ` ${JSON.stringify(payload)}` : "";
      console.info("[analytics]", event, payload ?? "");
      logger.log(`[analytics] ${event}${suffix}`);
    },
  };
}
