"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const START_HOUR = 8;
const END_HOUR = 18;
const ROW_HEIGHT = 80;

// --- Strict Types ---
type UserProfile = {
  name: string;
  email: string;
  level: number;
  xp: number;
  theme: string;
  ics_url?: string;
};

type TimetableEvent = {
  id: string;
  title: string;
  type: string; // e.g., "Lecture", "Lab", "Seminar"
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  location: string;
  professor: string;
};

type DashboardUiSettings = {
  lms_name?: string;
  timetable_placeholder?: string;
  lms_placeholder?: string;
};

type DashboardData = {
  user_name?: string;
  user_email?: string;
  university_name?: string;
  ui_settings?: DashboardUiSettings;
};

export default function MasterTimetablePage() {
  const router = useRouter();
  
  // App State
  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  
  // Timetable State
  const [events, setEvents] = useState<TimetableEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<TimetableEvent | null>(null);
  const [currentTimeOffset, setCurrentTimeOffset] = useState<number | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());
  
  // Navigation & Modals
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  
  // Settings & Forms
  const [currentTheme, setCurrentTheme] = useState("default");
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const hasFetched = useRef(false);

  // --- Fetch Data ---
  useEffect(() => {
    // Capture current theme from DOM
    const activeTheme = document.documentElement.getAttribute('data-theme') || 'default';
    setCurrentTheme(activeTheme);

    if (hasFetched.current) return;
    hasFetched.current = true;

    // Fast SWR Load from Cache
    const cachedEvents = localStorage.getItem("flowstudy_timetable");
    if (cachedEvents) {
      try {
        setEvents(JSON.parse(cachedEvents));
        setIsLoading(false);
      } catch(e) {}
    }

    const fetchLiveTimetable = async () => {
      try {
        const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
        if (!token) {
          router.push("/login");
          return;
        }

        const response = await fetch("http://localhost:8000/api/v1/dashboard/timetable/live", {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(errorData?.detail || `Server error: ${response.status}`);
        }

        const data = await response.json();
        
        // Cache fresh data and update UI
        localStorage.setItem("flowstudy_timetable", JSON.stringify(data));
        setEvents(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not sync with Timetable.");
      } finally {
        setIsLoading(false);
      }
    };
    
    fetchLiveTimetable();
  }, [router]);

  // --- Time Indicator Math ---
  useEffect(() => {
    const updateTimeLine = () => {
      const now = new Date();
      const isCurrentWeek = Math.abs(now.getTime() - currentDate.getTime()) < 7 * 24 * 60 * 60 * 1000;

      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();

      if (isCurrentWeek && currentHour >= START_HOUR && currentHour <= END_HOUR) {
        const offset = ((currentHour - START_HOUR) + (currentMinute / 60)) * ROW_HEIGHT;
        setCurrentTimeOffset(offset);
      } else {
        setCurrentTimeOffset(null);
      }
    };

    updateTimeLine();
    const interval = setInterval(updateTimeLine, 60000);
    return () => clearInterval(interval);
  }, [currentDate]);

  // --- Helpers ---
  const getEventStyles = (startTime: string, endTime: string) => {
    const [startH, startM] = startTime.split(":").map(Number);
    const [endH, endM] = endTime.split(":").map(Number);

    const topOffset = ((startH - START_HOUR) + (startM / 60)) * ROW_HEIGHT;
    const durationHours = (endH - startH) + ((endM - startM) / 60);
    const height = durationHours * ROW_HEIGHT;

    return { top: `${topOffset}px`, height: `${height}px` };
  };

  const getEventColors = (type: string) => {
    switch (type.toLowerCase()) {
      case "lecture": return "bg-theme-primary/20 border-theme-primary/40 text-theme-primary hover:bg-theme-primary/30";
      case "lab": return "bg-theme-accent/20 border-theme-accent/40 text-theme-accent hover:bg-theme-accent/30";
      case "seminar": return "bg-blue-500/20 border-blue-500/40 text-blue-500 hover:bg-blue-500/30";
      default: return "bg-theme-text/10 border-theme-border text-theme-text hover:bg-theme-text/20";
    }
  };

  const getMonday = (d: Date) => {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(date.setDate(diff));
  };

  const shiftWeek = (direction: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + (direction * 7));
    setCurrentDate(newDate);
  };

  const resetToToday = () => setCurrentDate(new Date());

  const monday = getMonday(currentDate);
  const weekDates = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const localDateStr = new Date(d.getTime() - (d.getTimezoneOffset() * 60000)).toISOString().split('T')[0];

    return {
      dayName: d.toLocaleDateString('en-US', { weekday: 'long' }),
      dateStr: localDateStr,
      displayDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      isToday: localDateStr === new Date(new Date().getTime() - (new Date().getTimezoneOffset() * 60000)).toISOString().split('T')[0]
    };
  });

  const monthDisplay = monday.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const timeLabels = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

  // --- Handlers ---
  const handleSaveSettings = async () => {
    setIsSavingSettings(true);
    setSaveSuccess(false);

    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      const response = await fetch("http://localhost:8000/api/v1/users/settings/ics-links", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          canvas_ics_url: canvasUrl !== "" ? canvasUrl : null,
          timetable_ics_url: timetableUrl !== "" ? timetableUrl : null
        })
      });

      if (!response.ok) throw new Error("Failed to save links");

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        setIsSettingsOpen(false);
      }, 2000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveTheme = async () => {
    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      
      localStorage.setItem('flowstudy_theme', currentTheme);

      await fetch("http://localhost:8000/api/v1/users/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ theme: currentTheme })
      });
      setIsThemeModalOpen(false);
    } catch (e) {
      console.error("Failed to save theme", e);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("flowstudy_token");
    localStorage.removeItem("token");
    localStorage.removeItem("access_token");
    localStorage.removeItem("flowstudy_timetable");
    router.push("/login");
  };

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-theme-main text-theme-text flex flex-col font-sans relative transition-colors duration-500">
      
      {/* Dynamic Ambient Background Layer */}
      <div className="theme-effect-bg"></div>
      
      {/* Decorative Glows */}
      <div className="absolute top-1/4 right-1/4 w-[600px] h-[600px] bg-theme-primary/5 rounded-full blur-[120px] pointer-events-none -z-10"></div>

      {/* Global Header & Pagination Controls */}
      <header className="px-6 py-4 flex flex-col md:flex-row justify-between items-center gap-4 border-b border-theme-border bg-theme-panel/80 backdrop-blur-xl sticky top-0 z-40 shadow-lg">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <button onClick={() => setIsNavOpen(true)} className="p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text shadow-sm active:scale-95 !rounded-xl">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div>
            <h1 className="text-xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight">Master Timetable</h1>
            <p className="text-xs text-theme-muted font-medium">{monthDisplay}</p>
          </div>
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 text-xs font-bold text-theme-muted hover:text-theme-text transition-colors ml-4 glass-panel px-3 py-1.5 shadow-sm active:scale-95 !rounded-lg"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
            Sync Feeds
          </button>
        </div>

        {/* Pagination Controls */}
        <div className="flex items-center gap-2 bg-black/10 p-1.5 rounded-xl border border-theme-border shadow-inner">
          <button onClick={() => shiftWeek(-1)} className="p-2 text-theme-muted hover:text-theme-text hover:bg-white/5 rounded-lg transition-colors active:scale-95">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
          {/* Date Picker */}
          <input
            type="date"
            value={new Date(currentDate.getTime() - (currentDate.getTimezoneOffset() * 60000)).toISOString().split('T')[0]}
            onChange={(e) => {
              if (e.target.value) setCurrentDate(new Date(e.target.value));
            }}
            className="bg-transparent border border-theme-border rounded-lg text-xs font-bold text-theme-text px-2 py-1.5 focus:outline-none focus:border-theme-primary cursor-pointer hover:bg-white/5 transition-colors"
          />
          <button onClick={resetToToday} className="px-4 py-1.5 text-xs font-bold text-theme-muted hover:text-theme-text hover:bg-white/5 rounded-lg transition-colors active:scale-95">
            Today
          </button>
          <button onClick={() => shiftWeek(1)} className="p-2 text-theme-muted hover:text-theme-text hover:bg-white/5 rounded-lg transition-colors active:scale-95">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </header>

      {/* Main Calendar Area */}
      <div className="flex-1 overflow-auto p-4 custom-scrollbar relative animate-fade-in-up">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-full space-y-4">
            <div className="w-12 h-12 border-4 border-theme-primary/30 border-t-theme-primary rounded-full animate-spin shadow-xp-glow"></div>
            <p className="text-theme-muted font-medium tracking-wide animate-pulse">Syncing Schedule...</p>
          </div>
        ) : error ? (
          <div className="max-w-7xl mx-auto mt-10 p-6 glass-panel !bg-red-500/10 !border-red-500/30 text-center">
            <p className="text-red-500 mb-4 font-bold">{error}</p>
          </div>
        ) : (
          <div className="min-w-[800px] max-w-7xl mx-auto glass-panel overflow-hidden flex flex-col">

            {/* Day Headers with Dates */}
            <div className="flex border-b border-theme-border bg-black/10">
              <div className="w-20 shrink-0 border-r border-theme-border"></div>
              {weekDates.map(dayObj => (
                <div key={dayObj.dateStr} className={`flex-1 py-4 text-center border-r border-theme-border last:border-r-0 ${dayObj.isToday ? 'bg-theme-primary/10 shadow-inner' : ''}`}>
                  <span className={`block text-xs font-bold uppercase tracking-wider ${dayObj.isToday ? 'text-theme-primary' : 'text-theme-muted'}`}>
                    {dayObj.dayName}
                  </span>
                  <span className={`text-sm font-semibold ${dayObj.isToday ? 'text-theme-text' : 'text-theme-muted'}`}>
                    {dayObj.displayDate}
                  </span>
                </div>
              ))}
            </div>

            {/* Grid Body */}
            <div className="flex relative bg-black/5">
              <div className="w-20 shrink-0 border-r border-theme-border bg-black/10">
                {timeLabels.map(hour => (
                  <div key={hour} className="text-xs font-semibold text-theme-muted opacity-70 text-right pr-3 relative" style={{ height: ROW_HEIGHT }}>
                    <span className="absolute -top-2 right-3">{hour}:00</span>
                  </div>
                ))}
              </div>

              <div className="flex-1 flex relative">
                <div className="absolute inset-0 pointer-events-none flex flex-col z-0">
                  {timeLabels.map(hour => (
                    <div key={hour} className="w-full border-t border-theme-border opacity-50" style={{ height: ROW_HEIGHT }}></div>
                  ))}
                </div>

                {/* Current Time Red Line */}
                {currentTimeOffset !== null && weekDates.some(d => d.isToday) && (
                  <div className="absolute left-0 right-0 z-30 pointer-events-none flex items-center" style={{ top: `${currentTimeOffset}px`, transform: 'translateY(-50%)' }}>
                    <div className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_12px_rgba(239,68,68,1),0_0_20px_rgba(239,68,68,0.6)] -ml-[5px]"></div>
                    <div className="flex-1 h-[2px] bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8),0_0_15px_rgba(239,68,68,0.5)]"></div>
                  </div>
                )}

                {/* Vertical Columns & Events filtered by Date */}
                {weekDates.map(dayObj => (
                  <div key={dayObj.dateStr} className={`flex-1 border-r border-theme-border last:border-r-0 relative z-20 ${dayObj.isToday ? 'bg-theme-primary/5' : ''}`}>
                    {events.filter(e => e.date === dayObj.dateStr).map(event => (
                      <div
                        key={event.id}
                        onClick={() => setSelectedEvent(event)}
                        className={`absolute left-1 right-1 rounded-xl border p-2.5 shadow-lg cursor-pointer transition-all overflow-hidden backdrop-blur-md flex flex-col hover:scale-[1.02] hover:z-30 ${getEventColors(event.type)}`}
                        style={getEventStyles(event.startTime, event.endTime)}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <span className="text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 bg-black/20 rounded-md truncate shadow-inner">
                            {event.type}
                          </span>
                        </div>
                        <h3 className="text-xs font-bold leading-tight mb-1 drop-shadow-sm">{event.title}</h3>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Out Navigation Drawer */}
      {isNavOpen && (
        <div
          className="fixed inset-0 z-[70] flex justify-start bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={() => setIsNavOpen(false)}
        >
          <div
            className="w-72 h-full glass-panel !rounded-none !border-y-0 !border-l-0 p-6 relative flex flex-col animate-[slideIn_0.2s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between mb-10">
              <h2 className="text-xl font-extrabold text-theme-text">Menu</h2>
              <button
                onClick={() => setIsNavOpen(false)}
                className="p-2 glass-panel hover:brightness-110 !rounded-lg text-theme-muted hover:text-theme-text transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Navigation Links */}
            <nav className="flex flex-col gap-2 flex-1">
              <Link href="/dashboard" className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-black/20 text-theme-text font-medium transition-colors border border-transparent hover:border-theme-border">
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
                Dashboard
              </Link>

              <Link href="/assignments" className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-black/20 text-theme-text font-medium transition-colors border border-transparent hover:border-theme-border">
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
                Kanban Board
              </Link>

              <Link href="/timetable" onClick={() => setIsNavOpen(false)} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-theme-primary/20 text-theme-primary font-semibold border border-theme-primary/30 transition-colors shadow-inner">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                Master Timetable
              </Link>
            </nav>

            {/* Bottom Menu Actions */}
            <div className="mt-auto flex flex-col gap-2 border-t border-theme-border pt-4 pb-2 px-4">
              <button
                onClick={() => {
                  setIsNavOpen(false);
                  setTimeout(() => setIsThemeModalOpen(true), 120);
                }}
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-theme-text hover:bg-black/20 rounded-xl transition-all w-full text-left border border-transparent hover:border-theme-border"
              >
                <svg className="w-5 h-5 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                </svg>
                Appearance
              </button>

              <button
                onClick={handleLogout}
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-red-500 hover:bg-red-500/10 rounded-xl transition-all w-full text-left border border-transparent hover:border-red-500/30"
              >
                <svg className="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Sign Out
              </button>
            </div>

            {/* Footer & Socials */}
            <div className="mt-auto pt-6 border-t border-theme-border transition-opacity duration-500 ease-in-out">
              <div className="text-[10px] text-theme-muted uppercase tracking-widest text-center font-bold">
                © 2026 FlowStudy. All rights reserved.
              </div>
            </div>
            
            <div className="mt-4 flex flex-row items-center gap-2 justify-center flex-wrap">
              <a href="https://github.com/csmkboza/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-theme-muted hover:text-theme-primary px-3 py-2 rounded-xl bg-black/20 hover:brightness-110 border border-theme-border w-fit shadow-sm transition-all hover:scale-105">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.388.6.113.82-.26.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.61-4.042-1.61-.546-1.387-1.336-1.757-1.336-1.757-1.09-.745.084-.729.084-.729 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.306 3.495.999.109-.776.417-1.305.76-1.605-2.665-.3-5.467-1.333-5.467-5.93 0-1.31.468-2.382 1.236-3.222-.124-.3-.536-1.52.117-3.176 0 0 1.008-.322 3.3 1.23a11.43 11.43 0 0 1 6.004 0c2.29-1.552 3.296-1.23 3.296-1.23.655 1.656.243 2.876.12 3.176.77.84 1.235 1.912 1.235 3.222 0 4.608-2.807 5.628-5.479 5.922.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.292 0 .318.216.69.825.576C20.565 21.797 24 17.298 24 12c0-6.63-5.37-12-12-12z" /></svg>
                <span>GitHub</span>
              </a>
              <a href="https://www.linkedin.com/in/kgbozan" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-theme-muted hover:text-theme-primary px-3 py-2 rounded-xl bg-black/20 hover:brightness-110 border border-theme-border w-fit shadow-sm transition-all hover:scale-105">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452H16.88v-5.569c0-1.328-.024-3.037-1.853-3.037-1.853 0-2.136 1.447-2.136 2.94v5.666H9.326V9h3.425v1.561h.049c.477-.9 1.637-1.85 3.368-1.85 3.602 0 4.266 2.37 4.266 5.456v6.285ZM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125ZM7.116 20.452H3.558V9h3.558v11.452ZM22.225 0H1.771C.792 0 0 .771 0 1.724v20.553C0 23.228.792 24 1.771 24h20.451C23.206 24 24 23.228 24 22.277V1.724C24 .771 23.206 0 22.225 0Z" /></svg>
                <span>LinkedIn</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Event Details Modal */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-opacity animate-fade-in-up"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="glass-panel p-6 max-w-sm w-full relative"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-md mb-2 inline-block ${getEventColors(selectedEvent.type).split(' ')[0]} ${getEventColors(selectedEvent.type).split(' ')[2]}`}>
                  {selectedEvent.type}
                </span>
                <h3 className="text-xl font-bold text-theme-text leading-tight">{selectedEvent.title}</h3>
              </div>
              <button onClick={() => setSelectedEvent(null)} className="text-theme-muted hover:text-theme-text bg-white/5 hover:bg-white/10 p-1.5 rounded-lg active:scale-95 transition-transform">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="space-y-3 mt-6 bg-black/10 p-4 rounded-2xl border border-theme-border shadow-inner">
              <div className="flex items-center gap-3 text-sm text-theme-text">
                <div className="w-8 h-8 rounded-full bg-theme-primary/20 flex items-center justify-center text-theme-primary border border-theme-primary/30">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-theme-muted font-bold uppercase tracking-wider">Date & Time</p>
                  <p className="font-medium">{selectedEvent.date}, {selectedEvent.startTime} - {selectedEvent.endTime}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm text-theme-text">
                <div className="w-8 h-8 rounded-full bg-theme-accent/20 flex items-center justify-center text-theme-accent border border-theme-accent/30">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-theme-muted font-bold uppercase tracking-wider">Location</p>
                  <p className="font-medium">{selectedEvent.location}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm text-theme-text">
                <div className="w-8 h-8 rounded-full bg-black/20 flex items-center justify-center text-theme-muted border border-theme-border">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-theme-muted font-bold uppercase tracking-wider">Instructor</p>
                  {/* Clean up generic "University Staff" from ICS feeds */}
                  <p className="font-medium">{selectedEvent.professor.toLowerCase().includes("staff") ? "TBA / University Staff" : selectedEvent.professor}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Data Sync Settings Modal */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={() => setIsSettingsOpen(false)}>
          <div className="glass-panel p-8 max-w-lg w-full relative overflow-hidden animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <div className="relative z-10">
              <h3 className="text-2xl font-bold text-theme-text mb-2">Data Sync Settings</h3>
              <p className="text-sm text-theme-muted mb-6">Paste your university ICS links here to sync your dashboard.</p>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-theme-primary uppercase tracking-wider mb-2">Timetable ICS Feed</label>
                  <input
                    type="text"
                    value={timetableUrl}
                    onChange={(e) => setTimetableUrl(e.target.value)}
                    placeholder={dashboardData?.ui_settings?.timetable_placeholder || "https://timetable.your-uni.ac.uk/..."}
                    className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-theme-accent uppercase tracking-wider mb-2">
                    {dashboardData?.ui_settings?.lms_name || "LMS"} ICS Feed
                  </label>
                  <input
                    type="text"
                    value={canvasUrl}
                    onChange={(e) => setCanvasUrl(e.target.value)}
                    placeholder={dashboardData?.ui_settings?.lms_placeholder || "https://your-uni.instructure.com/..."}
                    className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-accent focus:ring-1 focus:ring-theme-accent transition-all shadow-inner"
                  />
                </div>
              </div>

              <div className="mt-8 flex justify-end items-center gap-3">
                {saveSuccess && (
                  <div className="text-sm font-semibold text-green-500 flex items-center gap-2 mr-auto bg-green-500/10 px-3 py-1.5 rounded-lg border border-green-500/20">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                    Links Saved
                  </div>
                )}
                <button onClick={() => setIsSettingsOpen(false)} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:text-theme-text hover:bg-white/5 transition-colors">Cancel</button>
                <button onClick={handleSaveSettings} disabled={isSavingSettings} className="px-5 py-2.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 active:scale-95">
                  {isSavingSettings ? "Saving..." : "Save Links"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Theme Customization Modal */}
      {isThemeModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={() => setIsThemeModalOpen(false)}>
          <div className="glass-panel p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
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
              <button onClick={handleSaveTheme} className="w-full py-3 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl transition-all shadow-xp-glow active:scale-[0.98]">
                Save Appearance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}