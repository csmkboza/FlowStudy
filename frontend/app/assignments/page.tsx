"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type AssignmentTask = {
  id: string;
  course: string;
  title: string;
  dueDate: string;
  priority: string;
  status: string;
};

// Utilizing theme variables for dynamic column headers
const COLUMNS = [
  { id: "todo", title: "To Do", color: "text-theme-accent" },
  { id: "in-progress", title: "In Progress", color: "text-theme-primary" },
  { id: "completed", title: "Completed", color: "text-green-500" }
];

export default function AssignmentsKanbanPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<AssignmentTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  
  // Navigation & Theme States
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [currentTheme, setCurrentTheme] = useState("default");

  const hasFetched = useRef(false);

  // --- Fetch Live Data ---
  useEffect(() => {
    const activeTheme = document.documentElement.getAttribute('data-theme') || 'default';
    setCurrentTheme(activeTheme);

    if (hasFetched.current) return;
    hasFetched.current = true;

    // Fast SWR Load from Cache
    const cachedTasks = localStorage.getItem("flowstudy_tasks");
    if (cachedTasks) {
      try {
        setTasks(JSON.parse(cachedTasks));
        setIsLoading(false);
      } catch(e) {}
    }

    const fetchLiveAssignments = async () => {
      try {
        const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
        if (!token) {
          router.push("/login");
          return;
        }

        const response = await fetch("http://localhost:8000/api/v1/dashboard/assignments/live", {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(errorData?.detail || `Server error: ${response.status}`);
        }

        const data = await response.json() as AssignmentTask[];
        
        // Cache fresh data and update UI
        localStorage.setItem("flowstudy_tasks", JSON.stringify(data));
        setTasks(data);
      } catch (err) {
        const error = err instanceof Error ? err : new Error("Could not sync with Canvas. Please check your settings.");
        console.error(err);
        setError(error.message || "Could not sync with Canvas. Please check your settings.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchLiveAssignments();
  }, [router]);

  // --- Drag & Drop Handlers ---
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedTaskId(id);
    e.dataTransfer.effectAllowed = "move";
    setTimeout(() => {
      if (e.target instanceof HTMLElement) e.target.style.opacity = "0.4";
    }, 0);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    setDraggedTaskId(null);
    if (e.target instanceof HTMLElement) e.target.style.opacity = "1";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = async (e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    if (!draggedTaskId) return;

    const targetTaskId = draggedTaskId;
    setTasks(prevTasks =>
      prevTasks.map(task =>
        task.id === targetTaskId ? { ...task, status: columnId } : task
      )
    );
    setDraggedTaskId(null);

    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      await fetch(`http://localhost:8000/api/v1/dashboard/assignments/${targetTaskId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ status: columnId })
      });
    } catch (err) {
      console.error("Failed to persist task status drop:", err);
    }
  };

  // --- Handlers ---
  const handleLogout = () => {
    localStorage.removeItem("flowstudy_token");
    localStorage.removeItem("token");
    localStorage.removeItem("access_token");
    localStorage.removeItem("flowstudy_tasks");
    router.push("/login");
  };

  const handleSaveTheme = async () => {
    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      
      // 1. Commit to LocalStorage immediately to prevent theme flashing on reload
      localStorage.setItem("flowstudy_theme", currentTheme);
      
      // 2. Persist to Database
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

  const getPriorityColor = (priority: string) => {
    switch (priority.toLowerCase()) {
      case "high": return "bg-red-500/20 text-red-400 border-red-500/30";
      case "medium": return "bg-orange-500/20 text-orange-400 border-orange-500/30";
      case "low": return "bg-blue-500/20 text-blue-400 border-blue-500/30";
      default: return "bg-white/5 text-theme-muted border-theme-border";
    }
  };

  // --- Render Dynamic Content Area ---
  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center space-y-5 animate-fade-in-up">
          <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-theme-primary/20 blur-2xl animate-pulse"></div>
            <div className="w-14 h-14 rounded-full border-4 border-theme-primary/25 border-t-theme-primary animate-spin shadow-xp-glow"></div>
          </div>
          <p className="text-theme-muted font-medium tracking-wide animate-pulse">Syncing with LMS...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="flex-1 flex items-center justify-center p-6 animate-fade-in-up">
          <div className="max-w-md w-full p-8 glass-panel !bg-red-500/10 !border-red-500/30 text-center">
            <svg className="w-12 h-12 text-red-500 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <p className="text-red-400 mb-6 font-medium leading-relaxed drop-shadow-sm">{error}</p>
            <Link href="/dashboard?openSettings=1" className="inline-block text-sm font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 px-6 py-3 rounded-xl transition-colors active:scale-95">
              Configure LMS Settings
            </Link>
          </div>
        </div>
      );
    }

    if (tasks.length === 0) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 animate-fade-in-up">
          <div className="max-w-md w-full p-10 glass-panel text-center">
            <div className="w-16 h-16 bg-theme-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-theme-primary/20 shadow-inner">
              <svg className="w-8 h-8 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-theme-text mb-3">No Assignments Found</h2>
            <p className="text-theme-muted text-sm leading-relaxed mb-8">We couldn't find any assignments. Make sure you've added your valid LMS (e.g., Canvas, Blackboard) ICS link in the Dashboard settings.</p>
            <Link href="/dashboard?openSettings=1" className="w-full block px-5 py-3 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all active:scale-95">
              Open Settings
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 md:grid-cols-3 gap-6 h-full pb-6 animate-fade-in-up">
        {COLUMNS.map(column => (
          <div
            key={column.id}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, column.id)}
            className={`flex flex-col glass-panel overflow-hidden transition-all duration-300 ${
              draggedTaskId ? "border-dashed border-theme-primary/50 brightness-110" : ""
            }`}
          >
            {/* Column Header */}
            <div className="p-4 border-b border-theme-border flex items-center justify-between bg-black/20">
              <h2 className={`text-sm font-bold uppercase tracking-wider ${column.color}`}>
                {column.title}
              </h2>
              <span className="text-xs font-bold bg-white/5 border border-theme-border px-2.5 py-1 rounded-md text-theme-text shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
                {tasks.filter(t => t.status === column.id).length}
              </span>
            </div>

            {/* Column Body (Scrollable) */}
            <div className="flex-1 p-4 overflow-y-auto custom-scrollbar space-y-4 relative">
              {tasks.filter(t => t.status === column.id).map(task => (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, task.id)}
                  onDragEnd={handleDragEnd}
                  className="bg-white/5 border border-theme-border shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:bg-white/10 hover:border-theme-primary/50 p-5 rounded-2xl cursor-grab active:cursor-grabbing transition-all duration-200 group relative overflow-hidden"
                >
                  <div className="relative z-10">
                    <div className="flex justify-between items-start mb-3">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-theme-primary truncate pr-2">
                        {task.course}
                      </span>
                      <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0 ${getPriorityColor(task.priority)}`}>
                        {task.priority}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-theme-text mb-4 leading-relaxed transition-colors drop-shadow-sm">
                      {task.title}
                    </h3>
                    
                    <div className="flex items-center justify-between mt-auto">
                      <div className="flex items-center text-xs font-medium text-theme-muted bg-black/20 px-2.5 py-1.5 rounded-md border border-theme-border">
                        <svg className="w-3.5 h-3.5 mr-1.5 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        {new Date(task.dueDate).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {/* Empty Drop Zone */}
              {tasks.filter(t => t.status === column.id).length === 0 && (
                <div className={`h-28 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-colors ${draggedTaskId ? 'border-theme-primary/50 bg-theme-primary/10' : 'border-theme-border bg-black/10'}`}>
                  <svg className={`w-6 h-6 ${draggedTaskId ? 'text-theme-primary' : 'text-theme-muted'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  <span className={`text-xs font-semibold ${draggedTaskId ? 'text-theme-primary' : 'text-theme-muted'}`}>
                    Drop task here
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // --- Main Page Wrapper ---
  return (
    <div className="h-screen overflow-hidden flex flex-col custom-scrollbar bg-theme-main text-theme-text font-sans transition-colors duration-500 relative">
      
      {/* Decorative Background Elements */}
      <div className="theme-effect-bg"></div>
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-theme-primary/10 rounded-full blur-[120px] pointer-events-none z-0"></div>
      
      {/* Global Header */}
      <header className="max-w-7xl w-full mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-theme-border relative z-10 shrink-0">
        <div className="flex items-center gap-4">
          <button onClick={() => setIsNavOpen(true)} className="p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text active:scale-95 !rounded-xl">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div>
            <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight drop-shadow-sm">
              Assignments
            </h1>
            <p className="text-sm text-theme-muted mt-1 font-medium">Synced live from your connected LMS</p>
          </div>
        </div>
        <Link
          href="/dashboard"
          className="px-5 py-2.5 glass-panel hover:brightness-110 text-theme-text text-sm font-bold transition-all hover:border-theme-primary/50 active:scale-95 flex items-center justify-center gap-2 !rounded-xl"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Command Center
        </Link>
      </header>

      {/* Dynamic Content Container */}
      <div className="flex-1 overflow-y-auto p-6 md:p-8 relative z-10 flex flex-col">
        {renderContent()}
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
                className="p-2 bg-black/10 hover:bg-black/20 rounded-lg text-theme-muted hover:text-theme-text transition-colors border border-theme-border"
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

              <Link href="/assignments" onClick={() => setIsNavOpen(false)} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-theme-primary/20 text-theme-primary font-semibold border border-theme-primary/30 transition-colors shadow-inner">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
                Kanban Board
              </Link>

              <Link href="/timetable" className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-black/20 text-theme-text font-medium transition-colors border border-transparent hover:border-theme-border">
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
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

      {/* Theme Customization Modal */}
      {isThemeModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={() => setIsThemeModalOpen(false)}>
          <div className="glass-panel p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up" onClick={e => e.stopPropagation()}>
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
              <button onClick={handleSaveTheme} className="w-full py-3.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl transition-all shadow-xp-glow active:scale-[0.98]">
                Save Appearance
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}