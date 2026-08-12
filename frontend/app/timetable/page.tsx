"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useRouter } from "next/navigation";
import Navbar from "../../components/Navbar";

const START_HOUR = 8;
const END_HOUR = 18;
const ROW_HEIGHT = 80;

// --- Strict Types ---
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

function MasterTimetableContent() {
  const router = useRouter();

  // Timetable State
  const [events, setEvents] = useState<TimetableEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<TimetableEvent | null>(null);
  const [currentTimeOffset, setCurrentTimeOffset] = useState<number | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());

  // Settings & Forms
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const hasFetched = useRef(false);

  // --- Fetch Data ---
  useEffect(() => {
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

        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/timetable/live`, {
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
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/settings/ics-links`, {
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

  return (
    <div className="h-screen overflow-x-hidden overflow-y-auto custom-scrollbar bg-theme-main text-theme-text font-sans relative transition-colors duration-500">

      {/* Dynamic Ambient Background Layer */}
      <div className="theme-effect-bg"></div>

      {/* Decorative Glows */}
      <div className="absolute top-1/4 right-1/4 w-[600px] h-[600px] bg-theme-primary/5 rounded-full blur-[120px] pointer-events-none -z-10"></div>

      {/* Universal Global Navigation */}
      <Navbar />

      {/* Page Header & Pagination Controls */}
      <header className="px-6 py-4 flex flex-col md:flex-row justify-between items-center gap-4 border-b border-theme-border bg-theme-panel/80 backdrop-blur-xl sticky top-0 z-40 shadow-lg">
        <div className="flex items-center gap-4 w-full md:w-auto">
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
      <div className="p-4 relative animate-fade-in-up max-w-7xl mx-auto w-full pb-20">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-64 space-y-4">
            <div className="w-12 h-12 border-4 border-theme-primary/30 border-t-theme-primary rounded-full animate-spin shadow-xp-glow"></div>
            <p className="text-theme-muted font-medium tracking-wide animate-pulse">Syncing Schedule...</p>
          </div>
        ) : error ? (
          <div className="mt-10 p-6 glass-panel !bg-red-500/10 !border-red-500/30 text-center">
            <p className="text-red-500 mb-4 font-bold">{error}</p>
          </div>
        ) : (
          <>
            {/* MOBILE LAYOUT: Vertical Stack (Visible only on small screens) */}
            <div className="flex lg:hidden flex-col gap-6">
              {weekDates.map(dayObj => {
                const dayEvents = events
                  .filter(e => e.date === dayObj.dateStr)
                  .sort((a, b) => a.startTime.localeCompare(b.startTime)); // Sort chronologically

                return (
                  <div key={dayObj.dateStr} className={`glass-panel p-5 flex flex-col gap-4 relative overflow-hidden ${dayObj.isToday ? 'border-theme-primary/50 shadow-[0_0_15px_rgba(var(--primary-color),0.1)]' : ''}`}>
                    {/* Today Highlight Line */}
                    {dayObj.isToday && <div className="absolute top-0 left-0 w-1 h-full bg-theme-primary"></div>}
                    
                    <div className="border-b border-theme-border pb-3 flex justify-between items-end">
                      <div>
                        <h3 className={`text-xl font-bold tracking-tight ${dayObj.isToday ? 'text-theme-primary' : 'text-theme-text'}`}>
                          {dayObj.dayName}
                        </h3>
                        {dayObj.isToday && <span className="text-[10px] uppercase tracking-widest font-bold text-theme-primary animate-pulse">Current Day</span>}
                      </div>
                      <span className="text-sm text-theme-muted font-semibold">{dayObj.displayDate}</span>
                    </div>

                    {dayEvents.length === 0 ? (
                      <div className="py-4 flex flex-col items-center justify-center text-theme-muted/50">
                        <svg className="w-8 h-8 mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 13l4 4L19 7" /></svg>
                        <p className="text-sm italic">No classes scheduled.</p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {dayEvents.map(event => (
                          <div 
                            key={event.id} 
                            onClick={() => setSelectedEvent(event)} 
                            className={`p-4 rounded-2xl border shadow-sm cursor-pointer hover:scale-[1.02] transition-transform flex flex-col ${getEventColors(event.type)}`}
                          >
                            <div className="flex justify-between items-start mb-2.5">
                              <span className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 bg-black/20 rounded-lg shadow-inner">
                                {event.type}
                              </span>
                              <span className="text-xs font-bold bg-black/20 px-2 py-1 rounded-md shadow-inner text-theme-text border border-theme-border/50">
                                {event.startTime} - {event.endTime}
                              </span>
                            </div>
                            <h4 className="font-bold text-sm leading-snug mb-2 text-theme-text">{event.title}</h4>
                            <div className="flex items-center gap-2 text-xs font-medium opacity-90 mt-auto">
                              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                              <span className="truncate">{event.location}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* DESKTOP LAYOUT: Traditional Grid (Visible only on lg+ screens) */}
            <div className="hidden lg:flex min-w-[800px] glass-panel overflow-hidden flex-col">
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
          </>
        )}
      </div>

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

              {/* Conditionally Render Instructor Block */}
              {!selectedEvent.professor.toLowerCase().includes("staff") && (
                <div className="flex items-center gap-3 text-sm text-theme-text">
                  <div className="w-8 h-8 rounded-full bg-black/20 flex items-center justify-center text-theme-muted border border-theme-border">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs text-theme-muted font-bold uppercase tracking-wider">Instructor</p>
                    <p className="font-medium">{selectedEvent.professor}</p>
                  </div>
                </div>
              )}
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
    </div>
  );
}

export default function MasterTimetablePage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen overflow-hidden bg-theme-main relative">
          <div className="theme-effect-bg"></div>
          
          {/* Mock Navbar Area */}
          <div className="h-20 w-full glass-panel !rounded-none !border-x-0 !border-t-0 opacity-50"></div>
          
          {/* Mock Header Area */}
          <div className="px-6 py-4 mt-2">
            <div className="h-12 w-64 bg-theme-primary/20 rounded-lg animate-pulse"></div>
          </div>

          {/* Mock Calendar Grid */}
          <div className="max-w-7xl mx-auto p-4 w-full mt-4">
            <div className="h-[600px] glass-panel rounded-2xl animate-pulse flex">
              {/* Sidebar time column */}
              <div className="w-20 border-r border-theme-border bg-black/10"></div>
              {/* Day columns */}
              <div className="flex-1 flex">
                <div className="flex-1 border-r border-theme-border/50"></div>
                <div className="flex-1 border-r border-theme-border/50"></div>
                <div className="flex-1 border-r border-theme-border/50"></div>
                <div className="flex-1 border-r border-theme-border/50"></div>
                <div className="flex-1"></div>
              </div>
            </div>
          </div>
        </div>
      }
    >
      <MasterTimetableContent />
    </Suspense>
  );
}