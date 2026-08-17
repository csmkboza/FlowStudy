"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import SettingsModal, { isValidIcsLink } from "./SettingsModal";
import { useFlowSound } from "../lib/FlowSoundContext";

const ThemeModal = dynamic(() => import('./ThemeModal'), { ssr: false });

type NavbarProps = {
  onOpenSettings?: () => void;
  syncRequired?: boolean;
};

export default function Navbar({ onOpenSettings, syncRequired }: NavbarProps = {}) {
  const router = useRouter();
  const pathname = usePathname();

  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  
  // FIX: Introduce a staged theme state for live previews inside the modal
  const [stagedTheme, setStagedTheme] = useState("default");
  
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [dashboardData, setDashboardData] = useState<Record<string, unknown> | null>(null);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const { isPlaying, isMuted, volume, togglePlayback, toggleMute, setVolume, refreshStream } = useFlowSound();

  const isLoggedIn = useSyncExternalStore(
    (callback) => {
      window.addEventListener("storage", callback);
      return () => window.removeEventListener("storage", callback);
    },
    () => (typeof window === "undefined" ? false : !!localStorage.getItem("flowstudy_token")),
    () => false
  );

  const currentTheme = useSyncExternalStore(
    (callback) => {
      window.addEventListener("storage", callback);
      return () => window.removeEventListener("storage", callback);
    },
    () => (typeof window === "undefined" ? "default" : localStorage.getItem("flowstudy_theme") || "default"),
    () => "default"
  );

  // FIX: Ensure staged theme matches the active theme when the modal is opened
  useEffect(() => {
    if (isThemeModalOpen) {
      setStagedTheme(currentTheme);
    }
  }, [isThemeModalOpen, currentTheme]);

  const handleLogout = () => {
    localStorage.removeItem("flowstudy_token");
    localStorage.removeItem("token");
    localStorage.removeItem("access_token");
    localStorage.removeItem("flowstudy_dashboard");
    sessionStorage.removeItem("flowstudy_triage_done");
    setIsNavOpen(false);
    router.push("/login");
  };

  const handleSaveTheme = async () => {
    try {
      const token = localStorage.getItem("flowstudy_token");
      
      // FIX: Save the staged theme to local storage instead of the stale currentTheme
      localStorage.setItem('flowstudy_theme', stagedTheme);
      document.documentElement.setAttribute('data-theme', stagedTheme);
      
      // Trigger a storage event manually so useSyncExternalStore updates across the app instantly
      window.dispatchEvent(new Event("storage"));

      if (token) {
        await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ theme: stagedTheme })
        });
      }
    } catch (e) {
      console.error("Failed to save theme", e);
    }
    setIsThemeModalOpen(false);
  };

  const handleCancelTheme = () => {
    // FIX: Revert the DOM back to the true saved theme if the user clicks X
    document.documentElement.setAttribute('data-theme', currentTheme);
    setIsThemeModalOpen(false);
  };

  const handleOpenSettings = () => {
    if (onOpenSettings) {
      onOpenSettings();
      return;
    }

    const cachedDashboard = localStorage.getItem("flowstudy_dashboard");
    if (cachedDashboard) {
      try {
        const parsedDashboard = JSON.parse(cachedDashboard);
        setDashboardData(parsedDashboard);
      } catch (error) {
        console.error("Failed to parse dashboard cache", error);
      }
    }
    setCanvasUrl(localStorage.getItem("flowstudy_canvas_ics_url") || "");
    setTimetableUrl(localStorage.getItem("flowstudy_timetable_ics_url") || "");
    setIsSettingsModalOpen(true);
  };

  const handleSaveSettings = async () => {
    if (!isValidIcsLink(timetableUrl) || !isValidIcsLink(canvasUrl)) {
      return;
    }

    setIsSavingSettings(true);
    setSaveSuccess(false);

    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      if (!token) return;

      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/settings/ics-links`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify({
          canvas_ics_url: canvasUrl.trim() !== "" ? canvasUrl.trim() : null,
          timetable_ics_url: timetableUrl.trim() !== "" ? timetableUrl.trim() : null,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to save links");
      }

      if (canvasUrl.trim()) localStorage.setItem("flowstudy_canvas_ics_url", canvasUrl.trim());
      else localStorage.removeItem("flowstudy_canvas_ics_url");

      if (timetableUrl.trim()) localStorage.setItem("flowstudy_timetable_ics_url", timetableUrl.trim());
      else localStorage.removeItem("flowstudy_timetable_ics_url");

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        setIsSettingsModalOpen(false);
      }, 1800);
    } catch (error) {
      console.error("Failed to save settings", error);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSmoothScroll = (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
    if (pathname === targetPath || (targetPath === "/" && pathname === "/")) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setIsNavOpen(false);
    } else {
      setIsNavOpen(false);
    }
  };

  return (
    <>
      <nav className="max-w-7xl w-full mx-auto px-6 py-6 flex justify-between items-center relative z-40 shrink-0">

        {/* LEFT SIDE: Hamburger & Logo */}
        <div className="flex items-center">
          <div className={`transition-all duration-500 overflow-hidden flex items-center ${isLoggedIn ? 'w-12 opacity-100' : 'w-0 opacity-0'}`}>
            <button
              onClick={() => setIsNavOpen(true)}
              className="p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text shadow-sm active:scale-95 !rounded-xl shrink-0"
              aria-label="Open navigation menu"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
          <Link
            href={isLoggedIn ? "/dashboard" : "/"}
            onClick={(e) => handleSmoothScroll(e, isLoggedIn ? "/dashboard" : "/")}
            title="Return to Home"
            style={{ fontFamily: 'var(--font-caveat), cursive' }}
            className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight hover:scale-105 transition-transform cursor-pointer"
          >
            FlowStudy⠀
          </Link>
        </div>

        {/* CENTER: Audio Player */}
        <div className="absolute left-1/2 -translate-x-1/2 hidden md:flex items-center gap-3 px-4 py-2.5 rounded-full glass-panel min-w-[360px]">
          <button type="button" onClick={refreshStream} aria-label="Refresh FlowSound track" className="text-theme-muted hover:text-theme-text transition-colors" title="Resync Live Stream">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 11a8.1 8.1 0 0 0-14.7-4.7L3 8m0 0V3m0 5h5m-4 5a8.1 8.1 0 0 0 14.7 4.7L21 16m0 0v5m0-5h-5" /></svg>
          </button>
          <button
            type="button"
            onClick={togglePlayback}
            aria-label={isPlaying ? "Pause FlowSound" : "Play FlowSound"}
            className="text-theme-primary hover:text-theme-text transition-colors"
          >
            {isPlaying ? (
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" /></svg>
            ) : (
              <svg className="w-4 h-4 ml-0.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
            )}
          </button>
          <span className="text-[10px] font-bold uppercase tracking-wider text-theme-text flex-1 text-center">FlowSound Radio</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            aria-label="FlowSound volume"
            title="Adjust FlowSound volume"
            className="w-20 h-1.5 accent-[var(--primary-color)] cursor-ew-resize touch-pan-x"
            style={{
              background: `linear-gradient(to right, var(--primary-color) ${volume * 100}%, rgba(0,0,0,0.4) ${volume * 100}%)`,
            }}
          />
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? "Unmute FlowSound" : "Mute FlowSound"}
            className="text-theme-muted hover:text-theme-text transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {isMuted ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5L6 9H3v6h3l5 4V5zm8 5l-4 4m0-4l4 4" /> : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />}
            </svg>
          </button>
        </div>

        {/* RIGHT SIDE: Navigation & Actions */}
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="hidden lg:flex items-center gap-4 mr-1 px-4 py-2 rounded-full bg-theme-text/5 border border-theme-text/10 backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.18)] ring-1 ring-theme-text/5">

            <a
              href="https://github.com/csmkboza/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub Profile"
              title="GitHub"
              className="text-theme-muted hover:text-theme-primary transition-colors flex items-center justify-center p-1"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.388.6.113.82-.26.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.61-4.042-1.61-.546-1.387-1.336-1.757-1.336-1.757-1.09-.745.084-.729.084-.729 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.306 3.495.999.109-.776.417-1.305.76-1.605-2.665-.3-5.467-1.333-5.467-5.93 0-1.31.468-2.382 1.236-3.222-.124-.3-.536-1.52.117-3.176 0 0 1.008-.322 3.3 1.23a11.43 11.43 0 0 1 6.004 0c2.29-1.552 3.296-1.23 3.296-1.23.655 1.656.243 2.876.12 3.176.77.84 1.235 1.912 1.235 3.222 0 4.608-2.807 5.628-5.479 5.922.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.292 0 .318.216.69.825.576C20.565 21.797 24 17.298 24 12c0-6.63-5.37-12-12-12z" />
              </svg>
            </a>

            <span className="text-theme-muted/50 text-sm font-medium select-none px-0.5">|</span>

            <a
              href="https://www.linkedin.com/in/kgbozan"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="LinkedIn Profile"
              title="LinkedIn"
              className="text-theme-muted hover:text-theme-primary transition-colors flex items-center justify-center p-1"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20.447 20.452H16.88v-5.569c0-1.328-.024-3.037-1.853-3.037-1.853 0-2.136 1.447-2.136 2.94v5.666H9.326V9h3.425v1.561h.049c.477-.9 1.637-1.85 3.368-1.85 3.602 0 4.266 2.37 4.266 5.456v6.285ZM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125ZM7.116 20.452H3.558V9h3.558v11.452ZM22.225 0H1.771C.792 0 0 .771 0 1.724v20.553C0 23.228.792 24 1.771 24h20.451C23.206 24 24 23.228 24 22.277V1.724C24 .771 23.206 0 22.225 0Z" />
              </svg>
            </a>
          </div>

          <div className="flex items-center gap-3">
            {!isLoggedIn ? (
              <>
                <Link
                  href={pathname === "/about" ? "/" : "/about"}
                  onClick={(e) => handleSmoothScroll(e, pathname === "/about" ? "/" : "/about")}
                  className="hidden sm:block px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-bold glass-panel hover:brightness-110 text-theme-text transition-all hover:border-theme-primary/50 active:scale-95 !rounded-xl"
                >
                  {pathname === "/about" ? "Home" : "About"}
                </Link>
                <Link href="/login" className="px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-bold glass-panel hover:brightness-110 text-theme-text transition-all hover:border-theme-primary/50 active:scale-95 !rounded-xl">Sign In</Link>
              </>
            ) : (
              <>
                {pathname === "/" && (
                  <button
                    onClick={togglePlayback}
                    className={`md:hidden p-2.5 glass-panel hover:brightness-110 transition-all !rounded-xl shrink-0 flex items-center justify-center ${isPlaying ? 'text-theme-primary border-theme-primary/50 shadow-[0_0_15px_rgba(var(--primary-color),0.2)]' : 'text-theme-muted hover:text-theme-primary hover:border-theme-primary/50'}`}
                    aria-label="Toggle Music"
                    title={isPlaying ? "Pause FlowSound" : "Play FlowSound"}
                  >
                    {isPlaying ? (
                      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" /></svg>
                    ) : (
                      <svg className="w-5 h-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                    )}
                  </button>
                )}

                <button onClick={handleOpenSettings} className="relative p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-primary hover:border-theme-primary/50 !rounded-xl shrink-0" aria-label="Open Settings" title="Settings">
                  {syncRequired && (
                    <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                    </span>
                  )}
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><circle cx="12" cy="12" r="3" /></svg>
                </button>

                {!(isLoggedIn && pathname === "/") && (
                  <button onClick={() => setIsThemeModalOpen(true)} className="p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-primary hover:border-theme-primary/50 !rounded-xl shrink-0" aria-label="Customize Appearance" title="Customize Appearance">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" /></svg>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Slide-Out Navigation Drawer */}
      {isNavOpen && (
        <div className="fixed inset-0 z-[70] flex justify-start bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsNavOpen(false)}>
          <div className="w-72 h-full glass-panel !rounded-none !border-y-0 !border-l-0 p-6 relative flex flex-col animate-[slideIn_0.2s_ease-out]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-10">
              <h2 className="text-xl font-extrabold text-theme-text">Menu</h2>
              <button onClick={() => setIsNavOpen(false)} className="p-2 glass-panel hover:brightness-110 !rounded-lg text-theme-muted hover:text-theme-text transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <nav className="flex flex-col gap-2 flex-1">
              {[
                { path: "/dashboard", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6", label: "Dashboard" },
                { path: "/assignments", icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01", label: "Kanban Board" },
                { path: "/timetable", icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z", label: "Master Timetable" },
                { path: "/focus", icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z", label: "Focus Mode" },
                { path: "/about", icon: "M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z", label: "About FlowStudy" },
                { path: "/feedback", icon: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z", label: "Developer Feedback" }
              ].map((link) => {
                const isActive = pathname === link.path;
                return (
                  <Link
                    key={link.path}
                    href={link.path}
                    onClick={(e) => handleSmoothScroll(e, link.path)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors ${isActive ? "bg-theme-primary/20 text-theme-primary font-semibold border border-theme-primary/30" : "hover:bg-black/20 text-theme-text border border-transparent hover:border-theme-border"}`}
                  >
                    <svg className={`w-5 h-5 ${isActive ? "" : "opacity-70"}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={link.icon} /></svg>
                    {link.label}
                  </Link>
                )
              })}
            </nav>

            <div className="mt-auto flex flex-col gap-2 border-t border-theme-border pt-4 pb-2 px-4">
              <button onClick={() => { setIsNavOpen(false); setTimeout(() => setIsThemeModalOpen(true), 120); }} className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-theme-text hover:bg-black/20 rounded-xl transition-all w-full text-left border border-transparent hover:border-theme-border">
                <svg className="w-5 h-5 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" /></svg>
                Appearance
              </button>
              <button onClick={handleLogout} className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-red-500 hover:bg-red-500/10 rounded-xl transition-all w-full text-left border border-transparent hover:border-red-500/30">
                <svg className="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                Sign Out
              </button>

              <div className="flex items-center justify-around pt-3 mt-1 border-t border-theme-border/50">
                <a href="https://github.com/csmkboza/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs font-semibold text-theme-muted hover:text-theme-primary transition-colors py-1">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.388.6.113.82-.26.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.61-4.042-1.61-.546-1.387-1.336-1.757-1.336-1.757-1.09-.745.084-.729.084-.729 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.306 3.495.999.109-.776.417-1.305.76-1.605-2.665-.3-5.467-1.333-5.467-5.93 0-1.31.468-2.382 1.236-3.222-.124-.3-.536-1.52.117-3.176 0 0 1.008-.322 3.3 1.23a11.43 11.43 0 0 1 6.004 0c2.29-1.552 3.296-1.23 3.296-1.23.655 1.656.243 2.876.12 3.176.77.84 1.235 1.912 1.235 3.222 0 4.608-2.807 5.628-5.479 5.922.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.292 0 .318.216.69.825.576C20.565 21.797 24 17.298 24 12c0-6.63-5.37-12-12-12z" /></svg>
                  GitHub
                </a>
                <span className="text-theme-muted/30">•</span>
                <a href="https://www.linkedin.com/in/kgbozan" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs font-semibold text-theme-muted hover:text-theme-primary transition-colors py-1">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452H16.88v-5.569c0-1.328-.024-3.037-1.853-3.037-1.853 0-2.136 1.447-2.136 2.94v5.666H9.326V9h3.425v1.561h.049c.477-.9 1.637-1.85 3.368-1.85 3.602 0 4.266 2.37 4.266 5.456v6.285ZM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125ZM7.116 20.452H3.558V9h3.558v11.452ZM22.225 0H1.771C.792 0 0 .771 0 1.724v20.553C0 23.228.792 24 1.771 24h20.451C23.206 24 24 23.228 24 22.277V1.724C24 .771 23.206 0 22.225 0Z" /></svg>
                  LinkedIn
                </a>
              </div>

              <p className="px-4 pt-2 text-[10px] text-theme-muted text-center">
                © 2026 FlowStudy. All Rights Reserved.
              </p>
            </div>
          </div>
        </div>
      )}

      {isThemeModalOpen && (
        <ThemeModal
          currentTheme={stagedTheme}
          setCurrentTheme={setStagedTheme}
          handleSaveTheme={handleSaveTheme}
          closeModal={handleCancelTheme}
        />
      )}

      {!onOpenSettings && (
        <SettingsModal
          isOpen={isSettingsModalOpen}
          onClose={() => setIsSettingsModalOpen(false)}
          dashboardData={dashboardData}
          timetableUrl={timetableUrl}
          canvasUrl={canvasUrl}
          setTimetableUrl={setTimetableUrl}
          setCanvasUrl={setCanvasUrl}
          onSave={handleSaveSettings}
          isSavingSettings={isSavingSettings}
          saveSuccess={saveSuccess}
        />
      )}
    </>
  );
}