import Link from "next/link";
import Navbar from "../components/Navbar";

export default function NotFound() {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-theme-main text-theme-text flex flex-col relative">
      <div className="theme-effect-bg" aria-hidden="true"></div>
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-6 py-16 relative z-10">
        <div className="max-w-lg w-full glass-panel p-10 text-center animate-fade-in-up">
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-theme-primary mb-4">Error 404</p>
          <h1 className="text-4xl md:text-5xl font-extrabold text-theme-text mb-4">This route left the flow.</h1>
          <p className="text-theme-muted leading-relaxed mb-8">The page may have moved, or the address may be incorrect.</p>
          <Link href="/" className="inline-flex px-6 py-3.5 bg-theme-primary text-[var(--btn-text)] font-bold rounded-xl shadow-xp-glow hover:opacity-90 transition-all">
            Return home
          </Link>
        </div>
      </main>
    </div>
  );
}
