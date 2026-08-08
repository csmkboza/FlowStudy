"use client";

import Link from "next/link";
import { useEffect, useState, useRef } from "react";

export default function HomePage() {
  const [isClient, setIsClient] = useState(false);
  const blobRef = useRef<HTMLDivElement | null>(null);
  const targetPos = useRef({ x: 0, y: 0 });
  const currentPos = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [currentTheme, setCurrentTheme] = useState("default");

  useEffect(() => {
    setIsClient(true);
    // Read directly from the persistent localStorage set by layout.tsx
    const activeTheme = localStorage.getItem('flowstudy_theme') || 'default';
    setCurrentTheme(activeTheme);

    const onMove = (ev: MouseEvent) => {
      targetPos.current.x = ev.clientX;
      targetPos.current.y = ev.clientY;
      if (blobRef.current) blobRef.current.style.opacity = '0.35'; // Dimmed ambient mouse tracking glow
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

  const changeTheme = (themeId: string) => {
    setCurrentTheme(themeId);
    document.documentElement.setAttribute('data-theme', themeId);
    localStorage.setItem('flowstudy_theme', themeId);
  };

  return (
    <div className="min-h-screen bg-theme-main text-theme-text font-sans overflow-hidden relative transition-colors duration-500">

      {/* Dynamic Cursor Glow (Adapts to primary color) */}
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
      
      {/* Dimmed the background glow from bg-theme-primary/20 to bg-theme-primary/10 */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[600px] bg-theme-primary/10 rounded-full blur-[120px] pointer-events-none z-0 transition-colors duration-500"></div>

      {/* Navigation */}
      <nav className="max-w-7xl mx-auto px-6 py-6 flex justify-between items-center relative z-40">
        <Link 
          href="/" 
          style={{ fontFamily: "'Caveat', cursive" }} 
          className="text-4xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight hover:scale-105 transition-transform"
        >
          FlowStudy⠀
        </Link>
        
        <div className="flex items-center gap-4 sm:gap-6">
          <div className="hidden md:flex items-center gap-3 mr-2 px-4 py-2 rounded-full bg-theme-text/5 border border-theme-text/10 backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.18)] ring-1 ring-theme-text/5">
            <a href="https://github.com/csmkboza/" target="_blank" rel="noopener noreferrer" className="text-theme-muted hover:text-theme-primary transition-colors">
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.388.6.113.82-.26.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.61-4.042-1.61-.546-1.387-1.336-1.757-1.336-1.757-1.09-.745.084-.729.084-.729 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.306 3.495.999.109-.776.417-1.305.76-1.605-2.665-.3-5.467-1.333-5.467-5.93 0-1.31.468-2.382 1.236-3.222-.124-.3-.536-1.52.117-3.176 0 0 1.008-.322 3.3 1.23a11.43 11.43 0 0 1 6.004 0c2.29-1.552 3.296-1.23 3.296-1.23.655 1.656.243 2.876.12 3.176.77.84 1.235 1.912 1.235 3.222 0 4.608-2.807 5.628-5.479 5.922.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.292 0 .318.216.69.825.576C20.565 21.797 24 17.298 24 12c0-6.63-5.37-12-12-12z" /></svg>
            </a>
            <span className="text-theme-muted/50 text-sm font-medium select-none px-0.5">|</span>
            <a href="https://www.linkedin.com/in/kgbozan" target="_blank" rel="noopener noreferrer" className="text-theme-muted hover:text-theme-primary transition-colors">
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452H16.88v-5.569c0-1.328-.024-3.037-1.853-3.037-1.853 0-2.136 1.447-2.136 2.94v5.666H9.326V9h3.425v1.561h.049c.477-.9 1.637-1.85 3.368-1.85 3.602 0 4.266 2.37 4.266 5.456v6.285ZM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125ZM7.116 20.452H3.558V9h3.558v11.452ZM22.225 0H1.771C.792 0 0 .771 0 1.724v20.553C0 23.228.792 24 1.771 24h20.451C23.206 24 24 23.228 24 22.277V1.724C24 .771 23.206 0 22.225 0Z" /></svg>
            </a>
          </div>

          <Link
            href="/login"
            className="px-6 py-2.5 text-sm font-bold glass-panel hover:brightness-110 text-theme-text transition-all hover:border-theme-primary/50 hover:text-theme-primary active:scale-95 !rounded-xl"
          >
            Sign In
          </Link>
          <Link
            href="/register"
            className="px-6 py-2.5 text-sm font-bold bg-theme-primary text-btn rounded-theme backdrop-blur-md transition-all shadow-xp-glow hover:opacity-90 active:scale-95"
          >
            Get Started
          </Link>
          
          {/* Quick Theme Switcher for Homepage */}
          <button 
            onClick={() => setIsThemeModalOpen(true)}
            className="p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-primary hover:border-theme-primary/50 !rounded-xl"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
            </svg>
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <main className="max-w-7xl mx-auto px-6 pt-16 md:pt-24 pb-32 text-center relative z-20">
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
                
                {/* Soft gradient mask for smooth right-edge fade */}
                <linearGradient id="fadeEdge" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="60%" stopColor="white" />
                  <stop offset="100%" stopColor="transparent" />
                </linearGradient>
                <mask id="edgeMask">
                  <rect x="0" y="0" width="100" height="100" fill="url(#fadeEdge)" />
                </mask>
              </defs>

              {/* Dynamic radius perfectly interpolates between outer border and inner shape */}
              <rect x="5" y="5" width="90" height="90" className="glass-bg rounded-[calc(var(--ui-radius)*0.85)]" style={{ transition: 'all 0.5s ease', rx: 'calc(var(--ui-radius) * 0.85)', ry: 'calc(var(--ui-radius) * 0.85)' }} />
              
              <g mask="url(#edgeMask)">
                <text x="4" y="85" className="chalk-text glow" style={{ transition: 'fill 0.5s ease, filter 0.5s ease' }}>
                  flow
                </text>
              </g>
            </svg>
          </div>
          
          <div className="inline-flex items-center gap-3 px-4 py-2 !rounded-full glass-panel mb-8 hover:border-theme-primary/50 transition-all hover:scale-105 duration-300 hover:brightness-110">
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
        </div>

        {/* Feature Grid */}
        <section className="mt-32 md:mt-40 grid grid-cols-1 md:grid-cols-3 gap-6 text-left relative z-20">
          {[
            {
              title: "Live ICS Integration",
              desc: "Sync your specific university timetable directly to your dashboard. Never miss a lecture or room change again.",
              icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            },
            {
              title: "The Challenge Arena",
              desc: "Instantly generate tailored multiple-choice quizzes based on your current modules. Test your knowledge under pressure.",
              icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            },
            {
              title: "Rank Progression",
              desc: "Turn studying into a game. Earn XP by clearing challenges, track your daily flow state, and climb from Novice to Void Walker.",
              icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            }
          ].map((feature, i) => (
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

      {/* Theme Customization Modal */}
      {isThemeModalOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity"
          onClick={() => setIsThemeModalOpen(false)}
        >
          <div
            className="glass-panel p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-6 relative z-10">
              <h3 className="text-2xl font-bold text-theme-text">Application Theme</h3>
              <button onClick={() => setIsThemeModalOpen(false)} className="text-theme-muted hover:text-theme-text transition-colors active:scale-95 text-xl">✕</button>
            </div>

            <div className="grid grid-cols-2 gap-3 relative z-10">
              {[
                { id: "default", label: "Glassmorphism", hex: "#a855f7", shadow: "rgba(168,85,247,0.4)" },
                { id: "ice", label: "Arctic Frost", hex: "#38bdf8", shadow: "rgba(56,189,248,0.4)" },
                { id: "sakura", label: "Midnight Blossom", hex: "#ffb7c5", shadow: "rgba(255,183,197,0.6)" },
                { id: "amber", label: "Cyber Terminal", hex: "#ffb000", shadow: "rgba(255,176,0,0.5)" }
              ].map((theme) => {
                const isSelected = currentTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    onClick={() => changeTheme(theme.id)}
                    className={`py-4 rounded-xl font-bold text-xs uppercase tracking-wider border transition-all duration-300 ${isSelected ? 'scale-105' : 'bg-theme-text/5 border-theme-border text-theme-muted hover:border-theme-primary/50 hover:text-theme-text'}`}
                    style={isSelected ? { backgroundColor: `${theme.hex}20`, borderColor: theme.hex, color: theme.hex, boxShadow: `0 0 20px ${theme.shadow}` } : {}}
                  >
                    {theme.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-8 relative z-10">
              <button onClick={() => setIsThemeModalOpen(false)} className="w-full py-3 bg-theme-primary hover:opacity-90 text-btn font-bold rounded-xl transition-all shadow-xp-glow active:scale-[0.98]">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}