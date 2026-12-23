import { createToken } from "@render-layer/core";
import type { EventLogger } from "../types/event-logger.js";

export const EventLoggerToken = createToken<EventLogger>("EventLogger");
