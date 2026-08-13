"use client";

import { useEffect, useState } from "react";

type ToastType = "success" | "info" | "ai" | "error";

type Toast = { id: number; message: string; type: ToastType };

export function showToast(message: string, type: ToastType = "info", duration = 4000) {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent("app:toast", {
      detail: { message, type, duration },
    }),
  );
}

export default function GlobalToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const addToast = (message: string, type: ToastType = "info", duration = 4000) => {
      // FIX: Replaced mutable let counter with a bulletproof unique ID generator
      const id = Date.now() + Math.random(); 
      
      setToasts((t) => [...t, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((t) => t.filter((x) => x.id !== id));
      }, duration);
    };

    const onAuto = () => addToast("Network restored — retrying FlowSound", "info");
    const onManual = () => addToast("Retrying FlowSound...", "info");
    const onOffline = () => addToast("You are offline — FlowSound will retry when back online", "info");
    const onRetrying = () => addToast("Reconnecting to FlowSound...", "info");
    const onFailed = () => addToast("Stream disconnected — Retry available", "error");

    const onGeneric = (e: Event) => {
      const ce = e as CustomEvent<{ message?: string; type?: ToastType; duration?: number }>;
      const message = ce?.detail?.message;
      if (!message) return;
      addToast(message, ce.detail.type ?? "info", ce.detail.duration ?? 4000);
    };

    window.addEventListener("flowSound:autoretry", onAuto);
    window.addEventListener("flowSound:manualRetry", onManual);
    window.addEventListener("flowSound:offline", onOffline);
    window.addEventListener("flowSound:retrying", onRetrying);
    window.addEventListener("flowSound:failed", onFailed);
    window.addEventListener("app:toast", onGeneric);
    window.addEventListener("flowSound:toast", onGeneric);

    return () => {
      window.removeEventListener("flowSound:autoretry", onAuto);
      window.removeEventListener("flowSound:manualRetry", onManual);
      window.removeEventListener("flowSound:offline", onOffline);
      window.removeEventListener("flowSound:retrying", onRetrying);
      window.removeEventListener("flowSound:failed", onFailed);
      window.removeEventListener("app:toast", onGeneric);
      window.removeEventListener("flowSound:toast", onGeneric);
    };
  }, []);

  // FIX: Removed the early return null to prevent DOM tree layout thrashing

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`flex items-center gap-3 px-4 py-3 rounded-2xl border backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.45)] pointer-events-auto animate-[slideIn_0.3s_ease-out] transition-all ${
            toast.type === "ai"
              ? "bg-theme-panel/90 border-theme-primary/30 text-theme-text"
              : toast.type === "success"
                ? "bg-green-900/40 border-green-500/30 text-green-100"
                : toast.type === "error"
                  ? "bg-red-900/40 border-red-500/30 text-red-100"
                  : "bg-blue-900/40 border-blue-500/30 text-blue-100"
          }`}
        >
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-inner ${
              toast.type === "ai"
                ? "bg-theme-primary/20 text-theme-primary shadow-theme-primary/20"
                : toast.type === "success"
                  ? "bg-green-500/20 text-green-400 shadow-green-500/20"
                  : toast.type === "error"
                    ? "bg-red-500/20 text-red-400 shadow-red-500/20"
                    : "bg-blue-500/20 text-blue-400 shadow-blue-500/20"
            }`}
          >
            {toast.type === "ai" ? (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
              </svg>
            ) : toast.type === "success" ? (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : toast.type === "error" ? (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86l-7.2 12.5A2 2 0 004.81 19h14.38a2 2 0 001.72-2.64l-7.2-12.5a2 2 0 00-3.42 0z" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
          </div>
          <p className="text-sm font-semibold tracking-wide pr-2">{toast.message}</p>
        </div>
      ))}
    </div>
  );
}