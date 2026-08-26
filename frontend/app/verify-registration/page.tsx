"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { showToast } from "../../components/GlobalToast";
import { trackEvent } from "../../lib/telemetry";

type PendingRegistration = { registrationId: string; email: string };

const subscribeToRegistration = () => () => {};

const readPendingRegistration = () =>
  sessionStorage.getItem("flowstudy_temp_reg");

const parsePendingRegistration = (storedData: string | null): PendingRegistration | null => {
  if (!storedData) return null;
  try {
    const parsed = JSON.parse(storedData) as Partial<PendingRegistration>;
    if (typeof parsed.registrationId !== "string" || typeof parsed.email !== "string") {
      return null;
    }
    return { registrationId: parsed.registrationId, email: parsed.email };
  } catch {
    return null;
  }
};

export default function VerifyRegistrationPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const storedData = useSyncExternalStore(
    subscribeToRegistration,
    readPendingRegistration,
    () => null,
  );
  const tempData = useMemo(() => parsePendingRegistration(storedData), [storedData]);

  useEffect(() => {
    if (!tempData) router.replace("/register");
  }, [router, tempData]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempData) return;

    setError("");
    setIsLoading(true);

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/auth/verify-registration`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_id: tempData.registrationId,
          code: code
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Verification failed");
      }

      trackEvent("registration_verified", {
        email_domain: tempData.email.split("@")[1]
      });

      sessionStorage.removeItem("flowstudy_temp_reg");
      
      showToast("Registration successful! Redirecting to login...", "success");

      router.prefetch("/login");
      setTimeout(() => {
        router.push("/login?verified=true");
      }, 1000);

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An unexpected error occurred during verification.";
      setError(errorMessage);
      showToast(errorMessage, "error");
      setIsLoading(false);
    }
  };

  if (!tempData) return null;

  return (
    <div className="min-h-dvh overflow-x-hidden bg-theme-main flex flex-col items-center justify-center p-6 pt-24 sm:pt-6 relative transition-colors duration-500">
      
      {/* Dynamic Ambient Background Layer */}
      <div className="theme-effect-bg"></div>

      {/* Decorative Glows */}
      <div className="absolute top-1/4 right-1/3 w-[500px] h-[500px] bg-theme-primary/10 rounded-full blur-[120px] pointer-events-none -z-10 transition-colors duration-500"></div>
      <div className="absolute bottom-1/4 left-1/4 w-[400px] h-[400px] bg-theme-primary/5 rounded-full blur-[100px] pointer-events-none -z-10 transition-colors duration-500"></div>

      {/* Top Left Navigation Escape */}
      <div className="absolute top-6 left-6 z-20">
        <Link 
          href="/" 
          className="p-2.5 glass-panel hover:bg-black/20 text-theme-muted hover:text-theme-text transition-all !rounded-xl active:scale-95 flex items-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
          <span className="font-bold text-sm hidden sm:block">Return Home</span>
        </Link>
      </div>

      <div className="w-full max-w-md p-8 sm:p-10 glass-panel animate-fade-in-up mt-12 sm:mt-0 z-10 relative">

        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-theme-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-theme-primary/20 shadow-inner">
            <svg className="w-8 h-8 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <h1 className="text-3xl font-extrabold text-theme-text tracking-tight mb-3">Check Your Email</h1>
          <p className="text-sm text-theme-muted font-medium leading-relaxed">
            If registration can continue, a secure code was sent to <br/>
            <span className="font-semibold text-theme-text tracking-wide">{tempData.email}</span>
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div id="registration-code-error" role="alert" className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-sm font-medium flex items-start gap-3 animate-fade-in-up">
            <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleVerify} className="space-y-6">
          <div>
            <label htmlFor="registration-code" className="block text-xs font-bold text-theme-muted uppercase tracking-wider mb-2 text-center">
              Security Code
            </label>
            <input
              type="text"
              id="registration-code"
              name="registration-code"
              autoComplete="one-time-code"
              inputMode="numeric"
              required
              maxLength={6}
              pattern="[0-9]{6}"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "registration-code-error" : undefined}
              className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-4 text-2xl tracking-[0.5em] text-center text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all font-mono placeholder-gray-500 shadow-inner"
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || code.length !== 6}
            className="w-full py-4 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 disabled:grayscale active:scale-[0.98] flex justify-center items-center gap-2"
          >
            {isLoading ? (
              <>
                <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin opacity-80"></span>
                Verifying...
              </>
            ) : "Complete Registration"}
          </button>
        </form>

        <div className="mt-8 text-center border-t border-theme-border pt-6">
          <Link href="/register" className="text-sm font-semibold text-theme-primary hover:text-theme-text transition-colors">
            Entered the wrong email? Start over
          </Link>
        </div>

      </div>
    </div>
  );
}
