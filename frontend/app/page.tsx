"use client";

import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import { LANDING_FEATURES, APP_THEMES } from "../lib/constants";
import Navbar from "../components/Navbar";

export default function HomePage() {
  const [isClient, setIsClient] = useState(false);
  const blobRef = useRef<HTMLDivElement | null>(null);
  const targetPos = useRef({ x: 0, y: 0 });
  const currentPos = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  // Theme states for Landing Page Demo
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [currentTheme, setCurrentTheme] = useState("default");

  useEffect(() => {
    setIsClient(true);
    
    // Ensure the theme initializes correctly on mount
    const activeTheme = localStorage.getItem('flowstudy_theme') || 'default';
    setCurrentTheme(activeTheme);
    document.documentElement.setAttribute('data-theme', activeTheme);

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

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("opacity-100", "translate-y-0");
            entry.target.classList.remove("opacity-0", "translate-y-12");
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -50px 0px" }
    );

    const elements = document.querySelectorAll(".reveal-on-scroll");
    elements.forEach((el) => observer.observe(el));

    return () => {
      elements.forEach((el) => observer.unobserve(el));
      observer.disconnect(); 
    };
  }, []);

  // Save demo theme to local storage
  const handleSaveTheme = () => {
    localStorage.setItem('flowstudy_theme', currentTheme);
    document.documentElement.setAttribute('data-theme', currentTheme);
    setIsThemeModalOpen(false);
  };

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
      
      {/* Decorative Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[600px] bg-theme-primary/10 rounded-full blur-[120px] pointer-events-none z-0 transition-colors duration-500"></div>

      {/* Universal Global Navigation */}
      <Navbar />

      {/* Hero Section */}
      <main className="max-w-7xl mx-auto px-6 pt-12 md:pt-24 pb-32 text-center relative z-20">
        <div className="relative animate-fade-in-up">
          <div className="w-32 h-32 md:w-48 md:h-48 bg-xp-gradient rounded-theme shadow-xp-glow mx-auto mb-8 overflow-hidden p-[3px]">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
              <defs>
                <style>
                  {`
                    @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap');
                    .glass-bg {
                      fill: var(--bg-main);
                      stroke: var(--border-color);
                      stroke-width: 2;
                    }
                    .chalk-text {
                      font-family: 'Caveat', cursive;
                      font-size: 64px;
                      font-weight: 700;
                      fill: var(--primary-color);
                      letter-spacing: -2px;
                    }
                    .glow {
                      filter: drop-shadow(0px 0px 8px var(--primary-color));
                    }
                  `}
                </style>
                <linearGradient id="fadeEdge" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="60%" stopColor="white" />
                  <stop offset="100%" stopColor="transparent" />
                </linearGradient>
                <mask id="edgeMask">
                  <rect x="0" y="0" width="100" height="100" fill="url(#fadeEdge)" />
                </mask>
              </defs>

              <rect x="5" y="5" width="90" height="90" className="glass-bg rounded-[calc(var(--ui-radius)*0.85)]" style={{ transition: 'all 0.5s ease', rx: 'calc(var(--ui-radius) * 0.85)', ry: 'calc(var(--ui-radius) * 0.85)' }} />
              
              <g mask="url(#edgeMask)">
                <text x="4" y="85" className="chalk-text glow" style={{ transition: 'fill 0.5s ease, filter 0.5s ease' }}>
                  flow
                </text>
              </g>
            </svg>
          </div>
          
          <div className="inline-flex items-center gap-3 px-4 py-2 !rounded-full glass-panel mb-8 hover:border-theme-primary/50 transition-all hover:scale-105 duration-300 hover:brightness-110 cursor-default">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
            </span>
            <span className="text-xs font-bold text-theme-muted tracking-widest uppercase">The Gamified Engine is Live</span>
          </div>

          <h1 className="text-5xl md:text-7xl lg:text-8xl font-extrabold tracking-tighter mb-8 drop-shadow-2xl leading-[1.1]" style={{ fontFamily: "'Caveat', cursive" }}>
            Level up your <br className="hidden md:block" />
            <span className="text-transparent bg-clip-text bg-xp-gradient animate-gradient-x inline-block mt-2 md:mt-0">
              Academic Workflow_
            </span>
          </h1>

          <p className="max-w-2xl mx-auto text-base md:text-xl text-theme-muted mb-12 leading-relaxed font-medium px-4 md:px-0">
            Stop drowning in static PDFs and scattered portals. Unify your university timetable, test your knowledge in the AI Arena, and earn XP for every module you master.
          </p>
          
          {/* Mobile Only CTA */}
          <Link
            href="/register"
            className="sm:hidden inline-block w-full max-w-[200px] px-6 py-3.5 text-sm font-bold bg-theme-primary text-[var(--btn-text)] rounded-xl shadow-xp-glow active:scale-95"
          >
            Get Started
          </Link>
        </div>

        {/* Feature Grid */}
        <section className="mt-24 md:mt-40 grid grid-cols-1 md:grid-cols-3 gap-6 text-left relative z-20">
          {LANDING_FEATURES.map((feature, i) => (
            <div
              key={feature.title}
              className={`reveal-on-scroll opacity-0 translate-y-12 transition-all duration-700 ease-out glass-panel p-8 hover:-translate-y-2 group active:scale-[0.98] hover:shadow-xp-glow hover:border-theme-primary/50`}
              style={{ transitionDelay: `${(i + 1) * 100}ms` }}
            >
              <div className="w-14 h-14 bg-theme-primary/20 border border-theme-primary/30 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-all duration-300 shadow-inner group-hover:bg-theme-primary/40">
                <svg className="w-7 h-7 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">{feature.icon}</svg>
              </div>
              <h3 className="text-xl font-bold text-theme-text mb-3 group-hover:text-theme-primary transition-colors">{feature.title}</h3>
              <p className="text-theme-muted text-sm leading-relaxed font-medium transition-colors">{feature.desc}</p>
            </div>
          ))}
        </section>

        {/* Minimal Footer */}
        <footer className="mt-12 transition-all duration-500 ease-in-out">
          <div className="mt-auto pt-6 border-t border-theme-border">
            <div className="text-[10px] text-theme-muted uppercase tracking-widest text-center font-bold">
              © 2026 FlowStudy. All rights reserved.
            </div>
          </div>
        </footer>
      </main>

      {/* Floating Theme Toggle (Bottom Left) */}
      <button 
        onClick={() => setIsThemeModalOpen(true)}
        className="fixed bottom-6 left-6 z-[60] p-3 md:p-4 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-primary !rounded-full shadow-2xl active:scale-95 group flex items-center gap-3 animate-fade-in-up"
        aria-label="Customize Appearance"
      >
        <svg className="w-5 h-5 transition-transform group-hover:rotate-180 duration-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
        </svg>
        <span className="text-xs font-bold uppercase tracking-wider hidden md:block pr-1">Theme</span>
      </button>

      {/* Theme Customization Modal */}
      {isThemeModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={() => setIsThemeModalOpen(false)}>
          <div className="glass-panel p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6 relative z-10">
              <h3 className="text-2xl font-bold text-theme-text">Preview Theme</h3>
              <button onClick={() => setIsThemeModalOpen(false)} className="text-theme-muted hover:text-theme-text transition-colors active:scale-95 text-xl">✕</button>
            </div>
            
            <div className="grid grid-cols-2 gap-3 relative z-10">
              {APP_THEMES.map((theme) => {
                const isSelected = currentTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    onClick={() => {
                      setCurrentTheme(theme.id);
                      document.documentElement.setAttribute('data-theme', theme.id);
                    }}
                    className={`py-4 rounded-xl font-bold text-xs uppercase tracking-wider border transition-all duration-300 ${isSelected ? 'scale-105' : 'bg-black/40 border-theme-border text-theme-muted hover:border-theme-primary/50 hover:text-theme-text'}`}
                    style={isSelected ? { backgroundColor: `${theme.hex}20`, borderColor: theme.hex, color: theme.hex, boxShadow: `0 0 20px ${theme.shadow}` } : {}}
                  >
                    {theme.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-8 relative z-10">
              <button onClick={handleSaveTheme} className="w-full py-3.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl transition-all shadow-xp-glow active:scale-[0.98]">
                Apply Appearance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}