"use client";
import { useState, useEffect } from "react";
import Link from "next/link";

type AssignmentTask = {
  id: string;
  course: string;
  title: string;
  dueDate: string;
  priority: string;
  status: string;
};

export default function AssignmentsKanbanPage() {
  const [tasks, setTasks] = useState<AssignmentTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  const columns = [
    { id: "todo", title: "To Do", color: "text-pink-400", bg: "bg-pink-500/10", border: "border-pink-500/20" },
    { id: "in-progress", title: "In Progress", color: "text-purple-400", bg: "bg-purple-500/10", border: "border-purple-500/20" },
    { id: "completed", title: "Completed", color: "text-green-400", bg: "bg-green-500/10", border: "border-green-500/20" }
  ];

  // --- Fetch Live Data ---
  useEffect(() => {
    const fetchLiveAssignments = async () => {
      try {
        const token = localStorage.getItem("flowstudy_token");
        const response = await fetch("http://localhost:8000/api/v1/dashboard/assignments/live", {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          console.error("Backend Error Details:", errorData);
          throw new Error(errorData?.detail || `Server error: ${response.status}`);
        }

        const data = await response.json() as AssignmentTask[];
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
  }, []);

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

  const handleDrop = (e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    if (!draggedTaskId) return;

    setTasks(prevTasks =>
      prevTasks.map(task =>
        task.id === draggedTaskId ? { ...task, status: columnId } : task
      )
    );
    setDraggedTaskId(null);
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "high": return "bg-red-500/20 text-red-300 border-red-500/30";
      case "medium": return "bg-orange-500/20 text-orange-300 border-orange-500/30";
      case "low": return "bg-blue-500/20 text-blue-300 border-blue-500/30";
      default: return "bg-gray-500/20 text-gray-300 border-gray-500/30";
    }
  };

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(168,85,247,0.15),rgba(255,255,255,0))] text-white p-6">
      {/* Header */}
      <div className="max-w-7xl mx-auto flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-400">
            Assignments
          </h1>
          <p className="text-sm text-gray-400 mt-1">Synced live from your LMS</p>
        </div>
        <Link
          href="/dashboard?openSettings=1"
          className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm font-medium transition-colors"
        >
          Back to Dashboard
        </Link>
      </div>

      {/* Loading & Error States */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center h-[50vh] space-y-4">
          <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin"></div>
          <p className="text-gray-400 font-medium tracking-wide animate-pulse">Syncing with LMS...</p>
        </div>
      ) : error ? (
        <div className="max-w-7xl mx-auto p-6 bg-red-500/10 border border-red-500/20 rounded-3xl text-center">
          <p className="text-red-400 mb-4">{error}</p>
          <Link href="/dashboard?openSettings=1" className="text-sm text-white bg-white/10 px-4 py-2 rounded-xl hover:bg-white/20 transition-colors">
            Return to Dashboard Settings
          </Link>
        </div>
      ) : tasks.length === 0 ? (
        <div className="max-w-7xl mx-auto p-12 bg-white/5 border border-white/10 rounded-3xl text-center backdrop-blur-xl">
          <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-white/10">
            <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">No Assignments Found</h2>
          <p className="text-gray-400 max-w-md mx-auto mb-6">We couldn&apos;t find any assignments. Make sure you&apos;ve added your valid LMS (e.g, Canvas, Blackboard, Moodle) ICS link in the Dashboard settings.</p>
          <Link href="/dashboard?openSettings=1" className="px-5 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white text-sm font-bold rounded-xl shadow-lg transition-all">
            Open Settings
          </Link>
        </div>
      ) : (
        /* Kanban Board */
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 h-[calc(100vh-140px)] pb-6">
          {columns.map(column => (
            <div
              key={column.id}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, column.id)}
              className={`flex flex-col rounded-3xl border border-white/10 bg-slate-900/50 backdrop-blur-md overflow-hidden transition-colors ${draggedTaskId ? "border-dashed border-white/30" : ""
                }`}
            >
              {/* Column Header */}
              <div className={`p-4 border-b border-white/5 flex items-center justify-between ${column.bg}`}>
                <h2 className={`text-sm font-bold uppercase tracking-wider ${column.color}`}>
                  {column.title}
                </h2>
                <span className="text-xs font-bold bg-black/40 px-2 py-1 rounded-md text-gray-300">
                  {tasks.filter(t => t.status === column.id).length}
                </span>
              </div>

              {/* Column Body (Scrollable) */}
              <div className="flex-1 p-4 overflow-y-auto custom-scrollbar space-y-3">
                {tasks.filter(t => t.status === column.id).map(task => (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, task.id)}
                    onDragEnd={handleDragEnd}
                    className="bg-black/40 border border-white/5 hover:border-white/20 p-4 rounded-2xl cursor-grab active:cursor-grabbing transition-all shadow-lg group relative overflow-hidden"
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"></div>
                    <div className="relative z-10">
                      <div className="flex justify-between items-start mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-500 truncate pr-2">
                          {task.course}
                        </span>
                        <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0 ${getPriorityColor(task.priority)}`}>
                          {task.priority}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-gray-200 mb-3 leading-snug group-hover:text-white transition-colors">
                        {task.title}
                      </h3>
                      <div className="flex items-center text-xs text-gray-400">
                        <svg className="w-3.5 h-3.5 mr-1.5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        Due {new Date(task.dueDate).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Empty Drop Zone */}
                {tasks.filter(t => t.status === column.id).length === 0 && (
                  <div className="h-24 rounded-2xl border-2 border-dashed border-white/5 flex items-center justify-center text-xs text-gray-500 font-medium">
                    Drop tasks here
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}