"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { showToast } from "../../components/GlobalToast"; 
import { trackEvent } from "../../lib/telemetry";
import { apiFetch, notifyAuthChanged } from "../../lib/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  
  // UI States
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const formData = new URLSearchParams();
      formData.append("username", email);
      formData.append("password", password);

      const response = await apiFetch(
        "/api/v1/auth/login",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: formData.toString(),
        },
        { retryAuth: false, redirectOnUnauthorized: false },
      );

      if (!response.ok) {
        throw new Error("Invalid email or password");
      }

      notifyAuthChanged("authenticated");

      trackEvent("user_login", { 
        success: true,
        source: "standard_email_auth"
      });

      showToast("Authentication successful.", "success");
      
      const requestedPath = new URLSearchParams(window.location.search).get("next");
      let destination = "/dashboard";
      if (
        requestedPath?.startsWith("/") &&
        !requestedPath.startsWith("//") &&
        !requestedPath.includes("\\")
      ) {
        const requestedUrl = new URL(requestedPath, window.location.origin);
        if (requestedUrl.origin === window.location.origin) {
          destination = `${requestedUrl.pathname}${requestedUrl.search}${requestedUrl.hash}`;
        }
      }
      router.prefetch(destination);
      router.replace(destination);

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An unexpected error occurred during authentication.";
      setError(errorMessage);
      showToast(errorMessage, "error");

      trackEvent("user_login", { 
        success: false,
        error_type: errorMessage.includes("Invalid") ? "invalid_credentials" : "system_error"
      });
    } finally {
      setIsLoading(false);
    }
  };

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
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight mb-3">
            FlowStudy
          </h1>
          <p className="text-theme-muted text-sm font-medium leading-relaxed">
            Sign in to your academic command center.
          </p>
        </div>

        <form onSubmit={handleLogin} className="flex flex-col gap-6">
          {/* Error Alert */}
          {error && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-sm font-medium flex items-start gap-3 animate-fade-in-up" role="alert">
              <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              {error}
            </div>
          )}

          {/* Email Input */}
          <div>
            <label htmlFor="email" className="block text-xs font-bold text-theme-muted uppercase tracking-wider mb-2">Email Address</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <svg className="h-5 w-5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" /></svg>
              </div>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-11 pr-4 py-3.5 rounded-xl bg-black/20 border border-theme-border text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner"
                placeholder="username@university.ac.uk"
              />
            </div>
          </div>

          {/* Password Input */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label htmlFor="password" className="block text-xs font-bold text-theme-muted uppercase tracking-wider">Password</label>
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-theme-primary hover:text-theme-text transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <svg className="h-5 w-5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              </div>
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-11 pr-12 py-3.5 rounded-xl bg-black/20 border border-theme-border text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-theme-muted hover:text-theme-text transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" /></svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                )}
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-4 mt-2 rounded-xl bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold transition-all shadow-xp-glow disabled:opacity-50 disabled:grayscale active:scale-[0.98] flex justify-center items-center gap-2"
          >
            {isLoading ? (
              <>
                {/* Spinner inherits the dynamic button text color */}
                <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin opacity-80"></span>
                Authenticating...
              </>
            ) : "Sign In"}
          </button>
        </form>

        <div className="mt-8 text-center border-t border-theme-border pt-6">
          <p className="text-sm font-medium text-theme-muted">
            Don&apos;t have an account? <Link href="/register" className="text-theme-primary hover:text-theme-text transition-colors font-semibold ml-1">Register here</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
