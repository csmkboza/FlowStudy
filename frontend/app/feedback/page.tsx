"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Navbar from "../../components/Navbar";

declare global {
  interface Window {
    turnstile?: {
      render: (selector: string, options: Record<string, unknown>) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void; // Added remove method
    };
  }
}

export default function FeedbackPage() {
  const router = useRouter();
  
  // Form State
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [type, setType] = useState("General Feedback");
  const [message, setMessage] = useState("");
  
  // Anti-Bot States
  const [websiteHp, setWebsiteHp] = useState("");
  const [token, setToken] = useState("");
  const widgetIdRef = useRef<string | null>(null); // Stores the specific Turnstile widget ID
  
  // Hidden Context State
  const [course, setCourse] = useState("Unknown");
  const [level, setLevel] = useState(0);
  const [university_name, setUniversityName] = useState("Unknown");
  
  // UI States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchUserContext = async () => {
      try {
        const tokenVal = localStorage.getItem("flowstudy_token");
        if (!tokenVal) return;

        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me`, {
          headers: { "Authorization": `Bearer ${tokenVal}` }
        });

        if (res.ok) {
          const data = await res.json();
          setName(data.name || "");
          setEmail(data.email || "");
          setCourse(data.course || "Unknown");
          setLevel(data.level || 0);
          setUniversityName(data.university_name || "Unknown");
        }
      } catch (err) {
        console.error("Failed to load user context for feedback", err);
      }
    };

    fetchUserContext();
  }, []);

  useEffect(() => {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

    if (!document.getElementById("cloudflare-turnstile-script")) {
      const script = document.createElement("script");
      script.id = "cloudflare-turnstile-script";
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }

    let isRendered = false;

    const interval = setInterval(() => {
      const widgetContainer = document.getElementById("turnstile-widget");
      
      if (window.turnstile && widgetContainer && !isRendered) {
        if (widgetContainer.innerHTML !== "") {
          clearInterval(interval);
          return;
        }
        
        try {
          widgetIdRef.current = window.turnstile.render("#turnstile-widget", {
            sitekey: siteKey || "1x00000000000000000000AA",
            theme: "dark",
            callback: (tk: string) => {
              setToken(tk);
              setError(""); 
            },
          });
          isRendered = true;
          clearInterval(interval);
        } catch (e) {
          console.error("Turnstile failed to render:", e);
        }
      }
    }, 100);

    // Cleanup phase: remove interval AND destroy the Turnstile widget
    return () => {
      clearInterval(interval);
      if (window.turnstile && widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        } catch (e) {
          console.error("Turnstile failed to remove widget:", e);
        }
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");

    if (!token) {
      setError("Please complete the security verification challenge.");
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/feedback/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          type,
          message,
          course,
          level,
          university_name,
          website_hp: websiteHp, 
          token                  
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        let detailText = "Failed to send feedback. Please try again later.";
        
        if (Array.isArray(errData?.detail)) {
          detailText = errData.detail.map((item: { msg: string }) => item.msg).join(" ");
        } else if (typeof errData?.detail === "string") {
          detailText = errData.detail;
        }

        throw new Error(detailText);
      }

      setIsSuccess(true);
      
      setTimeout(() => {
        router.push("/dashboard");
      }, 2000);

    } catch (err) {
      setError(err instanceof Error ? err.message : "An unknown error occurred.");
      
      // Pass the specific widget ID to the reset function
      if (window.turnstile && widgetIdRef.current) {
        window.turnstile.reset(widgetIdRef.current);
        setToken(""); // Clear the dead token
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-theme-main text-theme-text flex flex-col relative overflow-hidden transition-colors duration-500">
      <div className="theme-effect-bg"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-theme-primary/5 rounded-full blur-[150px] pointer-events-none -z-10"></div>

      <Navbar />

      <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 max-w-3xl mx-auto w-full py-10 relative z-10">
        <div className="text-center mb-10 animate-fade-in-up">
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-wide text-theme-text mb-4 drop-shadow-md">
            Developer <span className="text-theme-primary">Feedback</span>
          </h1>
          <p className="text-theme-muted font-medium text-lg">
            Help shape the future of the platform. Report bugs, request features, or share your thoughts.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="w-full glass-panel p-8 md:p-10 animate-fade-in-up shadow-2xl relative overflow-hidden">
          
          {/* Honeypot Field */}
          <div aria-hidden="true" style={{ opacity: 0, position: "absolute", top: 0, left: 0, height: 0, width: 0, zIndex: -1, pointerEvents: "none" }}>
            <label htmlFor="website_hp">Leave this field blank</label>
            <input
              id="website_hp"
              type="text"
              name="website_hp"
              tabIndex={-1}
              autoComplete="off"
              value={websiteHp}
              onChange={(e) => setWebsiteHp(e.target.value)}
            />
          </div>

          {isSuccess && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-theme-main/90 backdrop-blur-sm animate-fade-in-up">
              <div className="w-16 h-16 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mb-4 border border-green-500/50">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
              </div>
              <h2 className="text-2xl font-bold text-theme-text">Transmission Successful</h2>
              <p className="text-theme-muted mt-2">Returning to Command Center...</p>
            </div>
          )}

          {error && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/50 text-red-500 rounded-xl text-center font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <label htmlFor="name" className="block text-sm font-bold text-theme-muted mb-2 uppercase tracking-wider">
                Your Name
              </label>
              <input
                id="name"
                type="text"
                required
                value={name}
                readOnly
                title="Name is parsed from your account and cannot be changed here."
                disabled={isSubmitting}
                className="w-full bg-theme-main/50 border border-theme-border rounded-xl px-4 py-3 text-theme-text opacity-80 cursor-not-allowed transition-all disabled:opacity-50"
              />
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-bold text-theme-muted mb-2 uppercase tracking-wider">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                readOnly
                title="Email is parsed from your account and cannot be changed here."
                disabled={isSubmitting}
                className="w-full bg-theme-main/50 border border-theme-border rounded-xl px-4 py-3 text-theme-text opacity-80 cursor-not-allowed transition-all disabled:opacity-50"
              />
            </div>
          </div>

          <div className="mb-6">
            <label htmlFor="type" className="block text-sm font-bold text-theme-muted mb-2 uppercase tracking-wider">
              Feedback Type
            </label>
            <select
              id="type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              disabled={isSubmitting}
              className="w-full bg-theme-main/50 border border-theme-border rounded-xl px-4 py-3 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all appearance-none disabled:opacity-50"
            >
              <option value="General Feedback">General Feedback</option>
              <option value="Bug Report">Bug Report</option>
              <option value="Feature Request">Feature Request</option>
              <option value="Module Correction">Module/Content Correction</option>
            </select>
          </div>

          <div className="mb-8">
            <label htmlFor="message" className="block text-sm font-bold text-theme-muted mb-2 uppercase tracking-wider">
              Message
            </label>
            <textarea
              id="message"
              required
              minLength={5}
              maxLength={2000}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={isSubmitting}
              className="w-full bg-theme-main/50 border border-theme-border rounded-xl px-4 py-3 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all resize-none disabled:opacity-50"
              placeholder="Describe your issue or idea in detail..."
            ></textarea>
          </div>

          {/* Styled Cloudflare Turnstile Wrapper */}
          <div className="mb-8 flex justify-center w-full">
            <div className="relative p-1 glass-panel !bg-black/20 !border-theme-border/50 rounded-xl shadow-inner transition-opacity overflow-hidden flex items-center justify-center min-h-[65px] min-w-[300px]">
              {!token && (
                <div className="absolute inset-0 flex items-center justify-center -z-10">
                  <div className="w-5 h-5 border-2 border-theme-primary/30 border-t-theme-primary rounded-full animate-spin"></div>
                </div>
              )}
              <div id="turnstile-widget" className="relative z-10"></div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-4 rounded-theme font-bold text-[var(--btn-text)] bg-theme-primary hover:opacity-90 transition-all shadow-xp-glow active:scale-[0.98] text-lg flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <div className="w-6 h-6 border-2 border-[var(--btn-text)] border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
                Send to Developer
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}