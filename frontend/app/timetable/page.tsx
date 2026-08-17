"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useRouter } from "next/navigation";
import Navbar from "../../components/Navbar";
import SettingsModal, { isValidIcsLink } from "../../components/SettingsModal";
import { showToast } from "../../components/GlobalToast";
import { trackEvent } from "../../lib/telemetry";

const START_HOUR = 8;
const END_HOUR = 18;
const ROW_HEIGHT = 80;

type TimetableEvent = {
  id: string;
  title: string;
  type: string;
  date: string;
  startTime: string;
  endTime: string;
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
  canvas_linked?: boolean;
  timetable_linked?: boolean;
  ui_settings?: DashboardUiSettings;
};

function MasterTimetableContent() {
  const router = useRouter();

  const [events, setEvents] = useState<TimetableEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<TimetableEvent | null>(null);
  const [currentTimeOffset, setCurrentTimeOffset] = useState<number | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const hasFetched = useRef(false);

  useEffect(() => {
    try {
      const cachedEvents = localStorage.getItem("flowstudy_timetable");
      if (cachedEvents) {
        setEvents(JSON.parse(cachedEvents));
        setIsLoading(false);
      }
      const cachedDashboard = localStorage.getItem("flowstudy_dashboard");
      if (cachedDashboard) {
        setDashboardData(JSON.parse(cachedDashboard));
      }
    } catch (e) {
      console.error("Failed to load local cache", e);
    }

    if (hasFetched.current) return;
    hasFetched.current = true;

    const fetchDashboardData = async () => {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      if (!token) return;

      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/`, {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!response.ok) return;

        const data = (await response.json()) as DashboardData;
        setDashboardData(data);
        localStorage.setItem("flowstudy_dashboard", JSON.stringify(data));
      } catch (err) {
        console.error("Failed to load dashboard settings", err);
      }
    };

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

        localStorage.setItem("flowstudy_timetable", JSON.stringify(data));
        setEvents(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not sync with Timetable.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchDashboardData();
    fetchLiveTimetable();
  }, [router]);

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

    const weeksFromNow = Math.round((newDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24 * 7));
    trackEvent("timetable_week_shifted", {
      direction: direction > 0 ? "future" : "past",
      weeks_from_now: weeksFromNow
    });
  };

  const resetToToday = () => setCurrentDate(new Date());

  const handleEventClick = (event: TimetableEvent) => {
    setSelectedEvent(event);
    
    const eventDate = new Date(event.date);
    const today = new Date();
    const daysAway = Math.ceil((eventDate.getTime() - today.getTime()) / (1000 * 3600 * 24));

    trackEvent("timetable_event_viewed", {
      event_type: event.type, 
      days_away: daysAway,
      course_title: event.title 
    });
  };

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

  const handleOpenSettings = () => {
    setCanvasUrl(localStorage.getItem("flowstudy_canvas_ics_url") || "");
    setTimetableUrl(localStorage.getItem("flowstudy_timetable_ics_url") || "");
    setIsSettingsOpen(true);
  };

  const handleSaveSettings = async () => {
    if (!isValidIcsLink(timetableUrl) || !isValidIcsLink(canvasUrl)) {
      showToast("Please enter valid ICS feed URLs before saving.", "error");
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
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          canvas_ics_url: canvasUrl.trim() !== "" ? canvasUrl.trim() : null,
          timetable_ics_url: timetableUrl.trim() !== "" ? timetableUrl.trim() : null
        })
      });

      if (!response.ok) throw new Error("Failed to save links");

      if (canvasUrl.trim()) localStorage.setItem("flowstudy_canvas_ics_url", canvasUrl.trim());
      else localStorage.removeItem("flowstudy_canvas_ics_url");

      if (timetableUrl.trim()) localStorage.setItem("flowstudy_timetable_ics_url", timetableUrl.trim());
      else localStorage.removeItem("flowstudy_timetable_ics_url");

      setSaveSuccess(true);
      showToast("Sync links saved successfully", "success");

      setDashboardData((prev) => prev ? ({
        ...prev,
        canvas_linked: canvasUrl.trim() !== "" ? true : prev.canvas_linked,
        timetable_linked: timetableUrl.trim() !== "" ? true : prev.timetable_linked
      }) : null);

      const timetableRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/timetable/live`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (timetableRes.ok) {
        const liveData = await timetableRes.json();
        localStorage.setItem("flowstudy_timetable", JSON.stringify(liveData));
        setEvents(liveData);
      }

      setTimeout(() => {
        setSaveSuccess(false);
        setIsSettingsOpen(false);
      }, 2000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save links", "error");
    } finally {
      setIsSavingSettings(false);
    }
  };

  const isSynced = Boolean(dashboardData?.canvas_linked && dashboardData?.timetable_linked);

  return (
    <div className="h-screen overflow-x-hidden overflow-y-auto custom-scrollbar bg-theme-main text-theme-text font-sans relative transition-colors duration-500">
      <div className="theme-effect-bg"></div>
      <div className="absolute top-1/4 right-1/4 w-[600px] h-[600px] bg-theme-primary/5 rounded-full blur-[120px] pointer-events-none -z-10"></div>

      <Navbar 
        onOpenSettings={handleOpenSettings} 
        syncRequired={dashboardData ? !isSynced : false} 
      />

      <header className="px-6 py-4 flex flex-col md:flex-row justify-between items-center gap-4 border-b border-theme-border bg-theme-panel/85 backdrop-blur-xl sticky top-0 z-40 shadow-lg">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <div>
            <h1 className="text-xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight">Master Timetable</h1>
            <p className="text-xs text-theme-muted font-medium">{monthDisplay}</p>
          </div>
          <button
            onClick={handleOpenSettings}
            className={`flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl glass-panel shadow-sm transition-all hover:brightness-110 active:scale-95 ml-4 ${isSynced ? 'text-green-500 !border-green-500/30' : 'text-amber-500 !border-amber-500/30'}`}
          >
            <span className="relative flex h-2 w-2">
              {!isSynced && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>}
              <span className={`relative inline-flex rounded-full h-2 w-2 ${isSynced ? 'bg-green-500' : 'bg-amber-500'}`}></span>
            </span>
            {isSynced ? 'Feeds Synced' : 'Sync Required'}
          </button>
        </div>

        <div className="flex items-center gap-2 bg-black/10 p-1.5 rounded-xl border border-theme-border shadow-inner">
          <button onClick={() => shiftWeek(-1)} className="p-2 text-theme-muted hover:text-theme-text hover:bg-white/5 rounded-lg transition-colors active:scale-95">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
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
            <div className="flex lg:hidden flex-col gap-6">
              {weekDates.map(dayObj => {
                const dayEvents = events
                  .filter(e => e.date === dayObj.dateStr)
                  .sort((a, b) => a.startTime.localeCompare(b.startTime));

                return (
                  <div key={dayObj.dateStr} className={`glass-panel p-5 flex flex-col gap-4 relative overflow-hidden ${dayObj.isToday ? 'border-theme-primary/50 shadow-[0_0_15px_rgba(var(--primary-color),0.1)]' : ''}`}>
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
                            onClick={() => handleEventClick(event)} 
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

            <div className="hidden lg:flex min-w-[800px] glass-panel overflow-hidden flex-col">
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

                  {currentTimeOffset !== null && weekDates.some(d => d.isToday) && (
                    <div className="absolute left-0 right-0 z-30 pointer-events-none flex items-center" style={{ top: `${currentTimeOffset}px`, transform: 'translateY(-50%)' }}>
                      <div className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_12px_rgba(239,68,68,1),0_0_20px_rgba(239,68,68,0.6)] -ml-[5px]"></div>
                      <div className="flex-1 h-[2px] bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8),0_0_15px_rgba(239,68,68,0.5)]"></div>
                    </div>
                  )}

                  {weekDates.map(dayObj => (
                    <div key={dayObj.dateStr} className={`flex-1 border-r border-theme-border last:border-r-0 relative z-20 ${dayObj.isToday ? 'bg-theme-primary/5' : ''}`}>
                      {events.filter(e => e.date === dayObj.dateStr).map(event => (
                        <div
                          key={event.id}
                          onClick={() => handleEventClick(event)}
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

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        dashboardData={dashboardData}
        timetableUrl={timetableUrl}
        canvasUrl={canvasUrl}
        setTimetableUrl={setTimetableUrl}
        setCanvasUrl={setCanvasUrl}
        onSave={handleSaveSettings}
        isSavingSettings={isSavingSettings}
        saveSuccess={saveSuccess}
      />
    </div>
  );
}

export default function MasterTimetablePage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen overflow-hidden bg-theme-main relative">
          <div className="theme-effect-bg"></div>
          <div className="h-20 w-full glass-panel !rounded-none !border-x-0 !border-t-0 opacity-50"></div>
          <div className="px-6 py-4 mt-2">
            <div className="h-12 w-64 bg-theme-primary/20 rounded-lg animate-pulse"></div>
          </div>
          <div className="max-w-7xl mx-auto p-4 w-full mt-4">
            <div className="h-[600px] glass-panel rounded-2xl animate-pulse flex">
              <div className="w-20 border-r border-theme-border bg-black/10"></div>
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