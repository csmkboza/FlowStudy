"use client";

import { useEffect, useState } from "react";

type Toast = { id: number; message: string };

export default function GlobalToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let idCounter = 1;

    const addToast = (message: string, duration = 4000) => {
      const id = idCounter++;
      setToasts((t) => [...t, { id, message }]);
      window.setTimeout(() => {
        setToasts((t) => t.filter((x) => x.id !== id));
      }, duration);
    };

    const onAuto = () => addToast("Network restored — retrying FlowSound");
    const onManual = () => addToast("Retrying FlowSound...");
    const onOffline = () => addToast("You are offline — FlowSound will retry when back online");
    const onRetrying = () => addToast("Reconnecting to FlowSound...");
    const onFailed = () => addToast("Stream disconnected — Retry available");

    window.addEventListener("flowSound:autoretry", onAuto);
    window.addEventListener("flowSound:manualRetry", onManual);
    window.addEventListener("flowSound:offline", onOffline);
    // Optional: flowSound:retrying/failed could be dispatched by provider in future
    window.addEventListener("flowSound:retrying", onRetrying);
    window.addEventListener("flowSound:failed", onFailed);

    // Also listen to generic toast events: {detail: {message, duration}}
    const onGeneric = (e: Event) => {
      const ce = e as CustomEvent;
      if (ce?.detail?.message) addToast(ce.detail.message, ce.detail.duration ?? 4000);
    };
    window.addEventListener("flowSound:toast", onGeneric);

    return () => {
      window.removeEventListener("flowSound:autoretry", onAuto);
      window.removeEventListener("flowSound:manualRetry", onManual);
      window.removeEventListener("flowSound:offline", onOffline);
      window.removeEventListener("flowSound:retrying", onRetrying);
      window.removeEventListener("flowSound:failed", onFailed);
      window.removeEventListener("flowSound:toast", onGeneric);
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-[1000] flex flex-col gap-3 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto px-4 py-2 rounded-full bg-black/80 text-white text-sm shadow-lg animate-fade-in-up">
          {t.message}
        </div>
      ))}
    </div>
  );
}
