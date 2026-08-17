"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "../../components/Navbar";
import { trackEvent } from "../../lib/telemetry";

type AssignmentTask = {
  id: string;
  course: string;
  title: string;
  dueDate: string;
  priority: string;
  status: string;
};

const getUserFriendlyFeedError = (message: string) => {
  const lower = message.toLowerCase();

  if (lower.includes("invalid") || lower.includes("malformed") || lower.includes("feed") || lower.includes("ics") || lower.includes("url") || lower.includes("link")) {
    return "Your LMS or timetable feed link appears invalid. Please update it in Settings and try again.";
  }

  return "We couldn’t sync your assignments feed. Please check your settings and try again.";
};

const COLUMNS = [
  { id: "todo", title: "To Do", color: "text-theme-accent" },
  { id: "in-progress", title: "In Progress", color: "text-theme-primary" },
  { id: "completed", title: "Finished", color: "text-green-500" }
];

export default function AssignmentsKanbanPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<AssignmentTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [hasSyncedFeeds, setHasSyncedFeeds] = useState(false);

  const hasFetched = useRef(false);

  useEffect(() => {
    if (hasFetched.current) return;
    hasFetched.current = true;

    const cachedTasks = localStorage.getItem("flowstudy_tasks");
    const cachedDashboard = localStorage.getItem("flowstudy_dashboard");
    if (cachedTasks) {
      try {
        setTasks(JSON.parse(cachedTasks));
        setIsLoading(false);
      } catch(e) {}
    }

    if (cachedDashboard) {
      try {
        const dashboard = JSON.parse(cachedDashboard);
        setHasSyncedFeeds(Boolean(dashboard?.canvas_linked && dashboard?.timetable_linked));
      } catch (e) {}
    }

    const fetchLiveAssignments = async () => {
      try {
        const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
        if (!token) {
          router.push("/login");
          return;
        }

        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/assignments/live`, {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(errorData?.detail || `Server error: ${response.status}`);
        }

        const data = await response.json() as AssignmentTask[];
        const dashboardData = JSON.parse(localStorage.getItem("flowstudy_dashboard") || "null");
        const isSynced = Boolean(dashboardData?.canvas_linked && dashboardData?.timetable_linked);

        setHasSyncedFeeds(isSynced);
        
        localStorage.setItem("flowstudy_tasks", JSON.stringify(data));
        setTasks(data);
      } catch (err) {
        const error = err instanceof Error ? err : new Error("Could not sync with Canvas. Please check your settings.");
        const friendlyMessage = getUserFriendlyFeedError(error.message);
        console.error("Failed to sync with Assignments Feed:", error);
        setHasSyncedFeeds(false);
        setError(friendlyMessage);
      } finally {
        setIsLoading(false);
      }
    };

    fetchLiveAssignments();
  }, [router]);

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
    const movedTask = tasks.find(t => t.id === targetTaskId);
    const oldStatus = movedTask?.status;

    setTasks(prevTasks =>
      prevTasks.map(task =>
        task.id === targetTaskId ? { ...task, status: columnId } : task
      )
    );
    setDraggedTaskId(null);

    if (movedTask && oldStatus !== columnId) {
      trackEvent("task_status_changed", { 
        assignment_id: targetTaskId, 
        old_status: oldStatus, 
        new_status: columnId,
        course: movedTask.course
      });

      if (columnId === "completed" && movedTask.dueDate) {
        const daysUntilDeadline = Math.ceil(
          (new Date(movedTask.dueDate).getTime() - new Date().getTime()) / (1000 * 3600 * 24)
        );
        trackEvent("task_completed", { 
          assignment_id: targetTaskId, 
          days_until_deadline: daysUntilDeadline,
          course: movedTask.course
        });
      }
    }

    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/assignments/${targetTaskId}/status`, {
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

    if (tasks.length === 0 && !hasSyncedFeeds) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 animate-fade-in-up">
          <div className="max-w-md w-full p-10 glass-panel text-center">
            <div className="w-16 h-16 bg-theme-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-theme-primary/20 shadow-inner">
              <svg className="w-8 h-8 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-theme-text mb-3">No Assignments Found</h2>
            <p className="text-theme-muted text-sm leading-relaxed mb-8">We couldn't find any assignments. Make sure you've added your valid LMS (e.g., Canvas, Blackboard, Moodle) ICS link in the Dashboard settings.</p>
            <Link href="/dashboard?openSettings=1" className="w-full block px-5 py-3 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all active:scale-95">
              Open Settings
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 h-full pb-6 animate-fade-in-up">
        {COLUMNS.map(column => (
          <div
            key={column.id}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, column.id)}
            className={`flex flex-col glass-panel overflow-hidden transition-all duration-300 min-h-[300px] md:min-h-0 ${
              draggedTaskId ? "border-dashed border-theme-primary/50 brightness-110" : ""
            }`}
          >
            {/* Column Header */}
            <div className="p-4 border-b border-theme-border bg-black/20">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className={`text-sm font-bold uppercase tracking-wider ${column.color}`}>
                    {column.title}
                  </h2>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-medium text-theme-muted/80" title='Tell FlowMind, "change assignment status"'>
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-theme-border bg-white/5 text-[9px] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                      i
                    </span>
                    <span>Tell FlowMind, "change assignment status"</span>
                  </div>
                </div>
                <span className="text-xs font-bold bg-white/5 border border-theme-border px-2.5 py-1 rounded-md text-theme-text shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] shrink-0 mt-0.5">
                  {tasks.filter(t => t.status === column.id).length}
                </span>
              </div>
            </div>

            {/* Column Body (Scrollable) */}
            <div className="flex-1 p-4 overflow-y-auto custom-scrollbar space-y-4 relative min-h-[180px] md:min-h-0">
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
                <div className={`flex-1 min-h-[180px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-colors ${draggedTaskId ? 'border-theme-primary/50 bg-theme-primary/10' : 'border-theme-border bg-black/10'}`}>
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
      
      {/* Universal Global Navigation */}
      <Navbar />
      
      {/* Secondary Local Header */}
      <header className="max-w-7xl w-full mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-theme-border relative z-10 shrink-0">
        <div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight drop-shadow-sm">
            Assignments
          </h1>
          <p className="text-sm text-theme-muted mt-1 font-medium">Synced live from your connected LMS</p>
        </div>
      </header>

      {/* Dynamic Content Container */}
      <div className="flex-1 overflow-y-auto p-6 md:p-8 relative z-10 flex flex-col">
        {renderContent()}
      </div>
    </div>
  );
}