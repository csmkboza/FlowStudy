"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function VerifyRegistrationPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [tempData, setTempData] = useState<{ name: string, email: string, password: string } | null>(null);

  useEffect(() => {
    const storedData = sessionStorage.getItem("flowstudy_temp_reg");
    if (!storedData) {
      router.push("/register");
      return;
    }
    setTempData(JSON.parse(storedData));
  }, [router]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempData) return;

    setError("");
    setIsLoading(true);

    try {
      const response = await fetch("http://localhost:8000/api/v1/auth/verify-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tempData.name,
          email: tempData.email,
          password: tempData.password,
          code: code
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Verification failed");
      }

      sessionStorage.removeItem("flowstudy_temp_reg");

      router.push("/login?verified=true");

    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  if (!tempData) return null;

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(236,72,153,0.15),rgba(255,255,255,0))] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-slate-900/80 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-8 relative overflow-hidden">

        {/* Ambient Glows */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-500/30 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-pink-500/20 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 mb-8 text-center">
          <div className="w-16 h-16 bg-purple-500/20 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-purple-500/30">
            <svg className="w-8 h-8 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <h2 className="text-3xl font-extrabold text-white mb-2">Check Your Email</h2>
          <p className="text-sm text-gray-400">
            We sent a 6-digit verification code to <span className="font-semibold text-white">{tempData.email}</span>
          </p>
        </div>

        {error && (
          <div className="relative z-10 mb-6 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleVerify} className="relative z-10 space-y-6">
          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 text-center">
              Security Code
            </label>
            <input
              type="text"
              required
              maxLength={6}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-4 text-2xl tracking-[0.5em] text-center text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all font-mono placeholder-gray-700"
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || code.length !== 6}
            className="w-full py-4 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white text-sm font-bold rounded-xl shadow-lg transition-all disabled:opacity-50 disabled:grayscale"
          >
            {isLoading ? "Verifying..." : "Complete Registration"}
          </button>
        </form>

        <div className="relative z-10 mt-6 text-center">
          <Link href="/register" className="text-sm text-purple-400 hover:text-purple-300 transition-colors">
            Entered the wrong email? Start over
          </Link>
        </div>

      </div>
    </div>
  );
}