"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import Navbar from "../../components/Navbar";
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About',
  description: 'Learn about FlowStudy, the gamified academic command center designed to help university students master their modules and unify their workflow.',
};

export default function AboutPage() {
  const [isClient, setIsClient] = useState(false);
  const blobRef = useRef<HTMLDivElement | null>(null);
  const targetPos = useRef({ x: 0, y: 0 });
  const currentPos = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    setIsClient(true);
    setIsLoggedIn(!!localStorage.getItem('flowstudy_token'));

    const onMove = (ev: MouseEvent) => {
      targetPos.current.x = ev.clientX;
      targetPos.current.y = ev.clientY;
      if (blobRef.current) blobRef.current.style.opacity = '0.35';
    };

    window.addEventListener("mousemove", onMove);
    const lerp = (a: number, b: number, n: number) => (1 - n) * a + n * b;

    const animate = () => {
      const cur = currentPos.current;
      const tgt = targetPos.current;
      
      cur.x = lerp(cur.x, tgt.x, 0.14);
      cur.y = lerp(cur.y, tgt.y, 0.14);

      const el = blobRef.current;
      if (el) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const x = cur.x - w / 2;
        const y = cur.y - h / 2;
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }

      rafRef.current = requestAnimationFrame(animate);
    };

    rafRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("mousemove", onMove);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-theme-main text-theme-text font-sans relative transition-colors duration-500">

      {/* Dynamic Cursor Glow */}
      {isClient && (
        <div
          ref={blobRef}
          className="pointer-events-none fixed z-30 hidden md:block"
          style={{
            width: 640,
            height: 320,
            borderRadius: '50%',
            background: 'radial-gradient(ellipse at center, var(--primary-color) 0%, transparent 60%)',
            filter: 'blur(80px)',
            transform: 'translate3d(-9999px,-9999px,0)',
            opacity: 0,
            transition: 'opacity 300ms ease',
            willChange: 'transform', 
          }}
        />
      )}

      {/* Dynamic Ambient Background Layer */}
      <div className="theme-effect-bg"></div>
      <div className="absolute top-0 right-1/4 w-[600px] h-[600px] bg-theme-primary/10 rounded-full blur-[150px] pointer-events-none z-0 transition-colors duration-500"></div>

      {/* Universal Global Navigation */}
      <Navbar />

      {/* Content Body */}
      <main className="max-w-5xl mx-auto px-6 pt-16 pb-32 relative z-20">
        
        <div className="text-center mb-24 animate-fade-in-up">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 !rounded-full glass-panel mb-6 border-theme-primary/30 shadow-inner">
            <span className="w-2 h-2 rounded-full bg-theme-primary animate-pulse"></span>
            <span className="text-[10px] font-bold text-theme-muted tracking-widest uppercase">Version 1.0 Beta — Active Development</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6 drop-shadow-lg">
            Master your <span className="text-transparent bg-clip-text bg-xp-gradient">Academic Workflow.</span>
          </h1>
          <p className="text-lg md:text-xl text-theme-muted max-w-2xl mx-auto leading-relaxed">
            FlowStudy is an advanced, gamified academic command center designed to unify university timetables, consolidate scattered LMS portals, and turn studying into an engaging progression system.
          </p>
        </div>

        {/* Mission / Tech Stack Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-16">
          
          <div className="glass-panel p-10 animate-fade-in-up" style={{ animationDelay: '100ms' }}>
            <div className="w-12 h-12 bg-theme-primary/20 rounded-xl flex items-center justify-center mb-6 border border-theme-primary/30">
              <svg className="w-6 h-6 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
            </div>
            <h3 className="text-xl font-bold text-theme-text mb-4">The Mission</h3>
            <p className="text-sm text-theme-muted leading-relaxed">
              Modern students shouldn't have to bounce between three different portals just to figure out where their next lecture is. We built FlowStudy to aggregate complex ICS feeds into a single, unified interface, leveraging AI to automatically triage tasks and generate custom study materials on the fly.
            </p>
            <p className="text-sm text-theme-primary font-bold mt-4">We are committed to continuous updates and feature expansion across 2026 and beyond.</p>
          </div>

          <div className="glass-panel p-10 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
            <div className="w-12 h-12 bg-theme-accent/20 rounded-xl flex items-center justify-center mb-6 border border-theme-accent/30">
              <svg className="w-6 h-6 text-theme-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
            </div>
            <h3 className="text-xl font-bold text-theme-text mb-4">Powered by Modern SaaS</h3>
            <p className="text-sm text-theme-muted leading-relaxed mb-6">
              Built on a resilient, decoupled architecture designed for high availability and strict data isolation.
            </p>
            <ul className="space-y-3 text-xs font-semibold text-theme-muted uppercase tracking-wider">
              <li className="flex items-center gap-3"><div className="w-1.5 h-1.5 rounded-full bg-theme-primary"></div> Next.js & Vercel (Edge UI)</li>
              <li className="flex items-center gap-3"><div className="w-1.5 h-1.5 rounded-full bg-theme-primary"></div> FastAPI & Docker (Containerized API)</li>
              <li className="flex items-center gap-3"><div className="w-1.5 h-1.5 rounded-full bg-theme-primary"></div> PostgreSQL & SQLAlchemy (Relational Data)</li>
              <li className="flex items-center gap-3"><div className="w-1.5 h-1.5 rounded-full bg-theme-primary"></div> Google Gemini (Intelligent Triage)</li>
            </ul>
          </div>
        </div>

        {/* README.md for nerds */}
        <div className="text-center mb-24 animate-fade-in-up" style={{ animationDelay: '300ms' }}>
          <Link 
            href="/readme" 
            className="inline-flex items-center gap-3 px-6 py-3 rounded-xl bg-black/20 hover:bg-black/40 border border-theme-border text-theme-muted hover:text-theme-text transition-all font-mono text-sm shadow-inner active:scale-95 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
            README.md for nerds
          </Link>
        </div>

        <div className="text-center animate-fade-in-up" style={{ animationDelay: '400ms' }}>
          <Link
            href={isLoggedIn ? "/dashboard" : "/register"}
            className="inline-flex px-8 py-4 text-base font-bold bg-theme-primary text-[var(--btn-text)] rounded-xl shadow-xp-glow hover:opacity-90 active:scale-95 transition-all items-center gap-3"
          >
            {isLoggedIn ? "Return to Dashboard" : "Create your Workspace"}
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
          </Link>
        </div>

      </main>
    </div>
  );
}