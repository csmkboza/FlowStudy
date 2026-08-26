import { apiFetch } from "./api";

interface TelemetryEvent {
  event_type: string;
  event_data: Record<string, unknown>;
  timestamp: string;
}

let eventQueue: TelemetryEvent[] = [];
let isProcessing = false;
let hasAuthenticatedSession = false;

const MAX_BATCH_SIZE = 50;
const MAX_EVENT_DATA_BYTES = 4 * 1024;
const MAX_QUEUE_SIZE = 200;
const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

export const setTelemetryAuthentication = (authenticated: boolean) => {
  if (hasAuthenticatedSession && !authenticated) {
    eventQueue = [];
  }
  hasAuthenticatedSession = authenticated;
};

export const trackEvent = (eventType: string, eventData: Record<string, unknown> = {}) => {
  if (!EVENT_TYPE_PATTERN.test(eventType)) return;

  try {
    const encodedData = new TextEncoder().encode(JSON.stringify(eventData));
    if (encodedData.byteLength > MAX_EVENT_DATA_BYTES) return;
  } catch {
    return;
  }

  eventQueue.push({
    event_type: eventType,
    event_data: eventData,
    timestamp: new Date().toISOString(),
  });
  if (eventQueue.length > MAX_QUEUE_SIZE) {
    eventQueue = eventQueue.slice(-MAX_QUEUE_SIZE);
  }
};

export const flushTelemetryQueue = async () => {
  if (eventQueue.length === 0 || isProcessing) return;

  if (!hasAuthenticatedSession) {
    if (eventQueue.length > MAX_BATCH_SIZE) {
      eventQueue = eventQueue.slice(-MAX_BATCH_SIZE);
    }
    return;
  }

  isProcessing = true;
  const batchToProcess = eventQueue.slice(0, MAX_BATCH_SIZE);
  eventQueue = eventQueue.slice(MAX_BATCH_SIZE);

  try {
    const response = await apiFetch(
      "/api/v1/telemetry/batch",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ events: batchToProcess }),
      },
      { redirectOnUnauthorized: false },
    );

    if (
      hasAuthenticatedSession &&
      (response.status === 401 || response.status === 429 || response.status >= 500)
    ) {
      eventQueue = [...batchToProcess, ...eventQueue];
      eventQueue = eventQueue.slice(0, MAX_QUEUE_SIZE);
    }
  } catch {
    if (hasAuthenticatedSession) {
      eventQueue = [...batchToProcess, ...eventQueue];
      eventQueue = eventQueue.slice(0, MAX_QUEUE_SIZE);
    }
  } finally {
    isProcessing = false;
  }
};

export const initTelemetryCycle = () => {
  if (typeof window === "undefined") return;

  const intervalId = window.setInterval(flushTelemetryQueue, 15000);

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      flushTelemetryQueue();
    }
  };
  window.addEventListener("visibilitychange", handleVisibilityChange);
  return () => {
    window.clearInterval(intervalId);
    window.removeEventListener("visibilitychange", handleVisibilityChange);
  };
};
