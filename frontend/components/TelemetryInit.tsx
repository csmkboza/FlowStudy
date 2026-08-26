"use client";

import { useEffect } from "react";
import { useAuth } from "../lib/AuthContext";
import { initTelemetryCycle, setTelemetryAuthentication } from "../lib/telemetry";

export default function TelemetryInit() {
  const { status } = useAuth();

  useEffect(() => {
    setTelemetryAuthentication(status === "authenticated");
  }, [status]);

  useEffect(() => {
    return initTelemetryCycle();
  }, []);

  return null; 
}
