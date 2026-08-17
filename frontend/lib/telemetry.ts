interface TelemetryEvent {
  event_type: string;
  event_data: Record<string, any>;
  timestamp: string;
}

let eventQueue: TelemetryEvent[] = [];
let isProcessing = false;

export const trackEvent = (eventType: string, eventData: Record<string, any> = {}) => {
  eventQueue.push({
    event_type: eventType,
    event_data: eventData,
    timestamp: new Date().toISOString(),
  });
};

export const flushTelemetryQueue = async () => {
  if (eventQueue.length === 0 || isProcessing) return;

  const token = localStorage.getItem("flowstudy_token");
  if (!token) {
    if (eventQueue.length > 50) eventQueue = eventQueue.slice(-50); 
    return;
  }

  isProcessing = true;
  const batchToProcess = [...eventQueue];
  eventQueue = [];

  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/telemetry/batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ events: batchToProcess })
    });

    if (!response.ok) {
      eventQueue = [...batchToProcess, ...eventQueue];
    }
  } catch (err) {
    eventQueue = [...batchToProcess, ...eventQueue];
  } finally {
    isProcessing = false;
  }
};

export const initTelemetryCycle = () => {
  if (typeof window === "undefined") return;

  setInterval(flushTelemetryQueue, 15000);

  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushTelemetryQueue();
    }
  });
};