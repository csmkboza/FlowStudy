"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  apiFetch,
  clearLegacyBearerTokens,
  setSessionHint,
  subscribeToAuthChanges,
} from "./api";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  status: AuthStatus;
  checkSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const checkGeneration = useRef(0);

  const checkSession = useCallback(async () => {
    const generation = ++checkGeneration.current;
    try {
      const response = await apiFetch(
        "/api/v1/auth/session",
        { method: "GET" },
        { redirectOnUnauthorized: false },
      );
      if (generation !== checkGeneration.current) return;
      const nextStatus = response.ok ? "authenticated" : "unauthenticated";
      if (response.ok) clearLegacyBearerTokens();
      setSessionHint(response.ok);
      setStatus(nextStatus);
    } catch {
      if (generation !== checkGeneration.current) return;
      setSessionHint(false);
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    const initialCheck = window.setTimeout(() => void checkSession(), 0);
    const unsubscribe = subscribeToAuthChanges((nextStatus) => {
      if (nextStatus === "authenticated") {
        setStatus("loading");
        void checkSession();
      } else {
        checkGeneration.current += 1;
        setStatus("unauthenticated");
      }
    });
    return () => {
      window.clearTimeout(initialCheck);
      unsubscribe();
    };
  }, [checkSession]);

  const value = useMemo(() => ({ status, checkSession }), [status, checkSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
