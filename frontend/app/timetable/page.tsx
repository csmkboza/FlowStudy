"use client";
import { useEffect, useState } from "react";
import Link from "next/dist/client/link";

const INITIAL_EVENTS = [
  {
    id: "1",
    title: "Data Structures & Algorithms",
    type: "Lecture",
    day: "Monday",
    startTime: "09:00",
    endTime: "11:00",
    location: "Lecture Theatre 1",
    professor: "Dr. Alan Turing"
  },
  {
    id: "2",
    title: "Software Engineering Lab",
    type: "Lab",
    day: "Monday",
    startTime: "13:00",
    endTime: "15:00",
    location: "Computer Room 304",
    professor: "Sarah Jenkins"
  },
  {
    id: "3",
    title: "Neuroinformatics",
    type: "Seminar",
    day: "Tuesday",
    startTime: "10:30",
    endTime: "12:00",
    location: "Room 412",
    professor: "Dr. John Hopfield"
  },
  {
    id: "4",
    title: "Systems Architecture",
    type: "Lecture",
    day: "Wednesday",
    startTime: "11:00",
    endTime: "13:00",
    location: "Main Hall",
    professor: "Prof. Grace Hopper"
  },
  {
    id: "5",
    title: "Advanced Java Concepts",
    type: "Lecture",
    day: "Thursday",
    startTime: "09:00",
    endTime: "10:30",
    location: "Lecture Theatre 2",
    professor: "James Gosling"
  },
  {
    id: "6",
    title: "Database Design Lab",
    type: "Lab",
    day: "Friday",
    startTime: "14:00",
    endTime: "16:00",
    location: "Lab B",
    professor: "Michael Stonebraker"
  }
];

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const START_HOUR = 8;
const END_HOUR = 18;
const ROW_HEIGHT = 80;

export default function MasterTimetablePage() {
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [currentTimeOffset, setCurrentTimeOffset] = useState<number | null>(null);
  useEffect(() => {
    const updateTimeLine = () => {
      const now = new Date();
      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();
      if (currentHour >= START_HOUR && currentHour <= END_HOUR) {
        const offset = ((currentHour - START_HOUR) + (currentMinute / 60)) * ROW_HEIGHT;
        setCurrentTimeOffset(offset);
      } else {
        setCurrentTimeOffset(null);
      }
    };

    updateTimeLine();
    const interval = setInterval(updateTimeLine, 60000);
    return () => clearInterval(interval);
  }, []);
  const getEventStyles = (startTime: string, endTime: string) => {
    const [startH, startM] = startTime.split(":").map(Number);
    const [endH, endM] = endTime.split(":").map(Number);
    const topOffset = ((startH - START_HOUR) + (startM / 60)) * ROW_HEIGHT;
    const durationHours = (endH - startH) + ((endM - startM) / 60);
    const height = durationHours * ROW_HEIGHT;

    return {
      top: `${topOffset}px`,
      height: `${height}px`,
    };
  };

  const getEventColors = (type: string) => {
    switch (type) {
      case "Lecture": return "bg-purple-500/20 border-purple-500/40 text-purple-200 hover:bg-purple-500/30";
      case "Lab": return "bg-pink-500/20 border-pink-500/40 text-pink-200 hover:bg-pink-500/30";
      case "Seminar": return "bg-blue-500/20 border-blue-500/40 text-blue-200 hover:bg-blue-500/30";
      default: return "bg-gray-500/20 border-gray-500/40 text-gray-200";
    }
  };

  const timeLabels = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

  return (
    <div className="min-h-screen bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(59,130,246,0.15),rgba(255,255,255,0))] text-white flex flex-col font-sans">
      
      {/* Global Header */}
      <header className="px-6 py-4 flex justify-between items-center border-b border-white/5 bg-slate-900/50 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setIsNavOpen(true)}
            className="p-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-colors text-gray-300 hover:text-white shadow-lg"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div>
            <h1 className="text-xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">
              Master Timetable
            </h1>
            <p className="text-xs text-gray-400 font-medium">University Schedule</p>
          </div>
        </div>
      </header>

      {/* Main Calendar Area */}
      <div className="flex-1 overflow-auto p-4 custom-scrollbar relative">
        <div className="min-w-[800px] max-w-7xl mx-auto bg-slate-900/40 border border-white/10 rounded-3xl backdrop-blur-xl overflow-hidden flex flex-col shadow-2xl">
          
          {/* Day Headers */}
          <div className="flex border-b border-white/10 bg-black/20">
            <div className="w-20 shrink-0 border-r border-white/5"></div> {/* Empty corner over times */}
            {DAYS.map(day => (
              <div key={day} className="flex-1 py-4 text-center border-r border-white/5 last:border-r-0">
                <span className="text-sm font-bold uppercase tracking-wider text-gray-300">{day}</span>
              </div>
            ))}
          </div>

          {/* Grid Body */}
          <div className="flex relative">
            {/* Time Labels Column */}
            <div className="w-20 shrink-0 border-r border-white/5 bg-black/10">
              {timeLabels.map(hour => (
                <div key={hour} className="text-xs font-semibold text-gray-500 text-right pr-3 relative" style={{ height: ROW_HEIGHT }}>
                  <span className="absolute -top-2 right-3">{hour}:00</span>
                </div>
              ))}
            </div>

            {/* Days Columns */}
            <div className="flex-1 flex relative">
              {/* Horizontal Grid Lines */}
              <div className="absolute inset-0 pointer-events-none flex flex-col z-0">
                {timeLabels.map(hour => (
                  <div key={hour} className="w-full border-t border-white/5" style={{ height: ROW_HEIGHT }}></div>
                ))}
              </div>

              {/* CURRENT TIME INDICATOR LINE */}
              {currentTimeOffset !== null && (
                <div 
                  className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                  style={{ top: `${currentTimeOffset}px`, transform: 'translateY(-50%)' }}
                >
                  {/* Glowing Dot */}
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_12px_rgba(239,68,68,1),0_0_20px_rgba(239,68,68,0.6)] -ml-[5px]"></div>
                  
                  {/* Glowing Line */}
                  <div className="flex-1 h-[2px] bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8),0_0_15px_rgba(239,68,68,0.5)]"></div>
                </div>
              )}

              {/* Day Vertical Columns & Events */}
              {DAYS.map(day => (
                <div key={day} className="flex-1 border-r border-white/5 last:border-r-0 relative z-20">
                  {INITIAL_EVENTS.filter(e => e.day === day).map(event => (
                    <div
                      key={event.id}
                      onClick={() => setSelectedEvent(event)}
                      className={`absolute left-1 right-1 rounded-xl border p-2.5 shadow-lg cursor-pointer transition-all overflow-hidden backdrop-blur-md flex flex-col ${getEventColors(event.type)}`}
                      style={getEventStyles(event.startTime, event.endTime)}
                    >
                      <div className="flex justify-between items-start mb-1">
                        <span className="text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 bg-black/20 rounded-md">
                          {event.type}
                        </span>
                        <span className="text-[10px] font-semibold opacity-70">
                          {event.startTime} - {event.endTime}
                        </span>
                      </div>
                      <h3 className="text-xs font-bold leading-tight mb-1 truncate">{event.title}</h3>
                      <p className="text-[10px] opacity-80 mt-auto truncate flex items-center gap-1">
                        <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                        {event.location}
                      </p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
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