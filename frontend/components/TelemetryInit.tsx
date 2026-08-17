"use client";

import { useEffect, useRef } from "react";
import { initTelemetryCycle } from "../lib/telemetry";

export default function TelemetryInit() {
  const initialized = useRef(false);

  useEffect(() => {
    if (!initialized.current) {
      initTelemetryCycle();
      initialized.current = true;
    }
  }, []);

  return null; 
}