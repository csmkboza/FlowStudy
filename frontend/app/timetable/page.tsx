"use client";
import { useState, useEffect } from "react";
import Link from "next/link";

const START_HOUR = 8;
const END_HOUR = 18;
const ROW_HEIGHT = 80;

export default function MasterTimetablePage() {
  const [events, setEvents] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [currentTimeOffset, setCurrentTimeOffset] = useState<number | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());

  useEffect(() => {
    const fetchLiveTimetable = async () => {
      try {
        const token = localStorage.getItem("flowstudy_token");
        const response = await fetch("http://localhost:8000/api/v1/dashboard/timetable/live", {
          headers: { "Authorization": `Bearer ${token}` }
        });
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(errorData?.detail || `Server error: ${response.status}`);
        }
        
        const data = await response.json();
        setEvents(data);
      } catch (err: any) {
        setError(err.message || "Could not sync with Timetable.");
      } finally {
        setIsLoading(false);
      }
    };
    fetchLiveTimetable();
  }, []);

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
    switch (type) {
      case "Lecture": return "bg-purple-500/20 border-purple-500/40 text-purple-200 hover:bg-purple-500/30";
      case "Lab": return "bg-pink-500/20 border-pink-500/40 text-pink-200 hover:bg-pink-500/30";
      case "Seminar": return "bg-blue-500/20 border-blue-500/40 text-blue-200 hover:bg-blue-500/30";
      default: return "bg-gray-500/20 border-gray-500/40 text-gray-200";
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

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(59,130,246,0.15),rgba(255,255,255,0))] text-white flex flex-col font-sans">
      
      {/* Global Header & Pagination Controls */}
      <header className="px-6 py-4 flex flex-col md:flex-row justify-between items-center gap-4 border-b border-white/5 bg-slate-900/50 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <button onClick={() => setIsNavOpen(true)} className="p-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-colors text-gray-300 hover:text-white shadow-lg">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div>
            <h1 className="text-xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">Master Timetable</h1>
            <p className="text-xs text-gray-400 font-medium">{monthDisplay}</p>
          </div>
        </div>

        {/* Pagination Controls */}
        <div className="flex items-center gap-2 bg-black/20 p-1.5 rounded-xl border border-white/10">
          <button onClick={() => shiftWeek(-1)} className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
          {/* Date Picker */}
          <input 
            type="date" 
            value={new Date(currentDate.getTime() - (currentDate.getTimezoneOffset() * 60000)).toISOString().split('T')[0]}
            onChange={(e) => {
              if (e.target.value) setCurrentDate(new Date(e.target.value));
            }}
            className="bg-transparent border border-white/10 rounded-lg text-xs font-bold text-gray-300 px-2 py-1.5 focus:outline-none focus:border-blue-500/50 cursor-pointer color-scheme-dark"
            style={{ colorScheme: 'dark' }}
          />
          <button onClick={resetToToday} className="px-4 py-1.5 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
            Today
          </button>
          <button onClick={() => shiftWeek(1)} className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </header>

      {/* Main Calendar Area */}
      <div className="flex-1 overflow-auto p-4 custom-scrollbar relative">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-full space-y-4">
            <div className="w-12 h-12 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin"></div>
            <p className="text-gray-400 font-medium tracking-wide animate-pulse">Syncing Schedule...</p>
          </div>
        ) : error ? (
          <div className="max-w-7xl mx-auto mt-10 p-6 bg-red-500/10 border border-red-500/20 rounded-3xl text-center">
            <p className="text-red-400 mb-4">{error}</p>
          </div>
        ) : (
          <div className="min-w-[800px] max-w-7xl mx-auto bg-slate-900/40 border border-white/10 rounded-3xl backdrop-blur-xl overflow-hidden flex flex-col shadow-2xl">
            
            {/* Day Headers with Dates */}
            <div className="flex border-b border-white/10 bg-black/20">
              <div className="w-20 shrink-0 border-r border-white/5"></div>
              {weekDates.map(dayObj => (
                <div key={dayObj.dateStr} className={`flex-1 py-3 text-center border-r border-white/5 last:border-r-0 ${dayObj.isToday ? 'bg-blue-500/10' : ''}`}>
                  <span className={`block text-xs font-bold uppercase tracking-wider ${dayObj.isToday ? 'text-blue-400' : 'text-gray-400'}`}>
                    {dayObj.dayName}
                  </span>
                  <span className={`text-sm font-semibold ${dayObj.isToday ? 'text-white' : 'text-gray-300'}`}>
                    {dayObj.displayDate}
                  </span>
                </div>
              ))}
            </div>

            {/* Grid Body */}
            <div className="flex relative">
              <div className="w-20 shrink-0 border-r border-white/5 bg-black/10">
                {timeLabels.map(hour => (
                  <div key={hour} className="text-xs font-semibold text-gray-500 text-right pr-3 relative" style={{ height: ROW_HEIGHT }}>
                    <span className="absolute -top-2 right-3">{hour}:00</span>
                  </div>
                ))}
              </div>

              <div className="flex-1 flex relative">
                <div className="absolute inset-0 pointer-events-none flex flex-col z-0">
                  {timeLabels.map(hour => (
                    <div key={hour} className="w-full border-t border-white/5" style={{ height: ROW_HEIGHT }}></div>
                  ))}
                </div>

                {currentTimeOffset !== null && weekDates.some(d => d.isToday) && (
                  <div className="absolute left-0 right-0 z-30 pointer-events-none flex items-center" style={{ top: `${currentTimeOffset}px`, transform: 'translateY(-50%)' }}>
                    <div className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_12px_rgba(239,68,68,1),0_0_20px_rgba(239,68,68,0.6)] -ml-[5px]"></div>
                    <div className="flex-1 h-[2px] bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8),0_0_15px_rgba(239,68,68,0.5)]"></div>
                  </div>
                )}

                {/* Vertical Columns & Events filtered by Date */}
                {weekDates.map(dayObj => (
                  <div key={dayObj.dateStr} className={`flex-1 border-r border-white/5 last:border-r-0 relative z-20 ${dayObj.isToday ? 'bg-blue-500/5' : ''}`}>
                    {events.filter(e => e.date === dayObj.dateStr).map(event => (
                      <div
                        key={event.id}
                        onClick={() => setSelectedEvent(event)}
                        className={`absolute left-1 right-1 rounded-xl border p-2.5 shadow-lg cursor-pointer transition-all overflow-hidden backdrop-blur-md flex flex-col ${getEventColors(event.type)}`}
                        style={getEventStyles(event.startTime, event.endTime)}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <span className="text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 bg-black/20 rounded-md truncate">
                            {event.type}
                          </span>
                        </div>
                        <h3 className="text-xs font-bold leading-tight mb-1">{event.title}</h3>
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
            className="w-72 h-full bg-slate-900/95 border-r border-white/10 shadow-[20px_0_50px_rgba(0,0,0,0.5)] p-6 relative flex flex-col animate-[slideIn_0.2s_ease-out]"
            onClick={(e) => e.stopPropagation()} 
          >
            <div className="flex items-center justify-between mb-10">
              <h2 className="text-xl font-extrabold text-white">Menu</h2>
              <button 
                onClick={() => setIsNavOpen(false)}
                className="p-2 bg-white/5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <nav className="flex flex-col gap-2 flex-1">
              <Link href="/dashboard" className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-white/5 text-gray-300 hover:text-white font-medium transition-colors border border-transparent hover:border-white/10">
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
                Dashboard
              </Link>

              <Link href="/assignments" className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-white/5 text-gray-300 hover:text-white font-medium transition-colors border border-transparent hover:border-white/10">
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
                Kanban Board
              </Link>

              <Link href="/timetable" onClick={() => setIsNavOpen(false)} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-blue-500/20 text-blue-300 font-semibold border border-blue-500/30 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                Master Timetable
              </Link>
            </nav>
          </div>
        </div>
      )}

      {/* Event Details Modal */}
      {selectedEvent && (
        <div 
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={() => setSelectedEvent(null)}
        >
          <div 
            className="bg-slate-900 border border-white/10 shadow-2xl rounded-3xl p-6 max-w-sm w-full relative"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-md mb-2 inline-block ${getEventColors(selectedEvent.type).split(' ')[0]} ${getEventColors(selectedEvent.type).split(' ')[2]}`}>
                  {selectedEvent.type}
                </span>
                <h3 className="text-xl font-bold text-white leading-tight">{selectedEvent.title}</h3>
              </div>
              <button onClick={() => setSelectedEvent(null)} className="text-gray-400 hover:text-white bg-white/5 p-1.5 rounded-lg">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="space-y-3 mt-6 bg-black/20 p-4 rounded-2xl border border-white/5">
              <div className="flex items-center gap-3 text-sm text-gray-300">
                <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-gray-500 font-semibold uppercase">Time</p>
                  <p className="font-medium">{selectedEvent.day}, {selectedEvent.startTime} - {selectedEvent.endTime}</p>
                </div>
              </div>
              
              <div className="flex items-center gap-3 text-sm text-gray-300">
                <div className="w-8 h-8 rounded-full bg-pink-500/20 flex items-center justify-center text-pink-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-gray-500 font-semibold uppercase">Location</p>
                  <p className="font-medium">{selectedEvent.location}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm text-gray-300">
                <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                </div>
                <div>
                  <p className="text-xs text-gray-500 font-semibold uppercase">Instructor</p>
                  <p className="font-medium">{selectedEvent.professor}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}