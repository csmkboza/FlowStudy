"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Dashboard() {
  const router = useRouter();
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<{ role: string, content: string }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const hasFetched = useRef(false);

  useEffect(() => {
    if (hasFetched.current) return;
    hasFetched.current = true;

    const fetchDashboard = async () => {
      const token = localStorage.getItem("flowstudy_token");

      if (!token) {
        router.push("/login");
        return;
      }

      try {
        const dashResponse = await fetch("http://localhost:8000/api/v1/dashboard/", {
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (dashResponse.status === 401) {
          localStorage.removeItem("flowstudy_token");
          router.push("/login");
          return;
        }

        if (!dashResponse.ok) throw new Error(`HTTP error! status: ${dashResponse.status}`);
        const data = await dashResponse.json();

        if (!data.university_name) {
          router.push("/onboarding");
          return;
        }

        setDashboardData(data);

        try {
          const historyResponse = await fetch("http://localhost:8000/api/v1/dashboard/chat/history", {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            }
          });

          if (historyResponse.ok) {
            const historyData = await historyResponse.json();
            if (historyData.length > 0) {
              setChatHistory(historyData);
            } else {
              setChatHistory([{ role: "ai", content: data.triage_prompt }]);
            }
          }
        } catch (err) {
          console.error("Failed to fetch chat history:", err);
          setChatHistory([{ role: "ai", content: data.triage_prompt }]);
        }

      } catch (err) {
        console.error("Failed to fetch dashboard:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, [router]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [chatHistory, isChatLoading]);

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setChatInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isChatLoading) return;

    const token = localStorage.getItem("flowstudy_token");
    if (!token) return;

    const userMsg = { role: "user", content: chatInput };
    setChatHistory((prev) => [...prev, userMsg]);
    setChatInput("");
    setIsChatLoading(true);

    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      const response = await fetch("http://localhost:8000/api/v1/dashboard/chat/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          message: chatInput,
          context: dashboardData.triage_prompt
        }),
      });

      const data = await response.json();
      setChatHistory((prev) => [...prev, { role: "ai", content: data.reply }]);
    } catch (e) {
      console.error("Chat failed:", e);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleMarkAsDone = async (assignmentId: number) => {
    const token = localStorage.getItem("flowstudy_token");
    if (!token) return;

    try {
      const response = await fetch(`http://localhost:8000/api/v1/dashboard/assignments/${assignmentId}/complete`, {
        method: "PATCH",
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (response.ok) {
        setDashboardData((prev: any) => ({
          ...prev,
          upcoming_deadlines: prev.upcoming_deadlines.filter((a: any) => a.id !== assignmentId),
          active_assignments: prev.active_assignments - 1,
          completed_assignments: prev.completed_assignments + 1,
        }));
      }
    } catch (error) {
      console.error("Failed to mark assignment as done:", error);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("flowstudy_token");
    router.push("/login");
  };

  const handleSaveSettings = async () => {
    const token = localStorage.getItem("flowstudy_token");
    if (!token) return;

    setIsSavingSettings(true);
    try {
      const response = await fetch("http://localhost:8000/api/v1/settings/ics-links", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          canvas_ics_url: canvasUrl || null,
          timetable_ics_url: timetableUrl || null
        })
      });

      if (response.ok) {
        setIsSettingsOpen(false);
        window.location.reload();
      }
    } catch (error) {
      console.error("Failed to save settings:", error);
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(236,72,153,0.15),rgba(255,255,255,0))] text-gray-100 p-4 md:p-8 font-sans flex flex-col justify-center">

      {loading ? (
        <div className="flex flex-col items-center justify-center h-full space-y-4">
          <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin"></div>
          <p className="text-gray-400 font-medium tracking-wide animate-pulse">Initializing Context Engine...</p>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-8 h-[calc(100vh-4rem)] min-h-[700px]">

          {/* ========================================= */}
          {/* LEFT COLUMN: THE GLASS CHAT UI            */}
          {/* ========================================= */}
          <div className="lg:col-span-2 flex flex-col bg-white/5 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl overflow-hidden relative">

            {/* Subtle top glow effect */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-pink-500/50 via-purple-500/50 to-indigo-500/50"></div>

            {/* Chat Header */}
            <div className="px-6 py-4 border-b border-white/10 bg-black/10 backdrop-blur-md z-10 flex justify-between items-center shrink-0">
              <h2 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-gray-100 to-gray-400">
                FlowStudy Assistant
              </h2>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-2 text-xs font-semibold text-green-400 bg-green-400/10 px-3 py-1.5 rounded-full border border-green-400/20 shadow-[0_0_10px_rgba(74,222,128,0.2)]">
                  <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
                  AI Online
                </span>

                {/* Settings Button */}
                <button
                  onClick={() => setIsSettingsOpen(true)}
                  className="p-2 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all"
                  title="Data Sync Settings"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </button>

                {/* Account Menu */}
                <div className="relative">
                  <button
                    onClick={() => setIsAccountMenuOpen(!isAccountMenuOpen)}
                    className="p-2 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </button>

                  {isAccountMenuOpen && (
                    <div className="absolute right-0 mt-3 w-48 bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl py-2 z-50 overflow-hidden">
                      <div className="px-4 py-2 border-b border-white/5 mb-1">
                        <p className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Account</p>
                      </div>
                      <button
                        onClick={handleLogout}
                        className="w-full text-left px-4 py-2.5 text-sm font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors flex items-center gap-2"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Chat Messages Area */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar scroll-smooth">
              {chatHistory.map((msg, idx) => (
                <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] md:max-w-[75%] p-4 shadow-lg prose prose-sm ${msg.role === "user"
                    ? "bg-gradient-to-br from-pink-500/80 to-purple-600/80 text-white rounded-2xl rounded-tr-sm backdrop-blur-md border border-white/20 prose-invert prose-p:leading-relaxed"
                    : "bg-black/40 backdrop-blur-md border border-white/10 text-gray-200 rounded-2xl rounded-tl-sm prose-invert prose-p:leading-relaxed prose-a:text-purple-400 prose-strong:text-purple-300"
                    }`}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                </div>
              ))}

              {isChatLoading && (
                <div className="flex justify-start">
                  <div className="p-4 rounded-2xl rounded-tl-sm shadow-lg bg-black/40 backdrop-blur-md border border-white/10 flex gap-2 items-center h-[52px]">
                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce"></span>
                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></span>
                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input Area */}
            <div className="p-4 bg-black/20 backdrop-blur-lg border-t border-white/10 shrink-0">
              <div className="relative flex items-center max-w-4xl mx-auto">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={chatInput}
                  disabled={isChatLoading}
                  onChange={handleInput}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder="Ask about your assignments, schedule, or study plans..."
                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-5 pr-14 py-4 text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 transition-all shadow-inner resize-none max-h-32 overflow-y-auto custom-scrollbar"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={isChatLoading || !chatInput.trim()}
                  className="absolute right-3 bottom-3 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 disabled:opacity-50 disabled:hover:scale-100 text-white p-2.5 rounded-xl shadow-lg transition-transform hover:scale-105 active:scale-95"
                >
                  <svg className="w-5 h-5 ml-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                </button>
              </div>
            </div>
          </div>

          {/* ========================================= */}
          {/* RIGHT COLUMN: STATS, CLASSES, DEADLINES   */}
          {/* ========================================= */}
          <div className="flex flex-col gap-6 h-full">

            {/* Top Card: Quick Stats */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-5 flex justify-around items-center text-center shrink-0">
              <div>
                <h3 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-400">{dashboardData?.active_assignments || 0}</h3>
                <p className="text-[10px] text-gray-400 mt-1 uppercase tracking-wider font-semibold">Active</p>
              </div>
              <div className="w-px h-10 bg-white/10"></div>
              <div>
                <h3 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-indigo-400">{dashboardData?.calendar_events?.length || 0}</h3>
                <p className="text-[10px] text-gray-400 mt-1 uppercase tracking-wider font-semibold">Classes</p>
              </div>
            </div>

            {/* Middle Card: Classes */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-5 flex-1 flex flex-col min-h-0 overflow-hidden">
              <h3 className="text-sm font-bold text-gray-100 mb-4 flex items-center justify-between shrink-0">
                Upcoming Classes
                <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] px-2 py-0.5 rounded-full font-medium">LJMU Timetable</span>
              </h3>
              <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                {dashboardData?.calendar_events?.length > 0 ? (
                  <ul className="space-y-3">
                    {dashboardData.calendar_events.map((event: any, idx: number) => {
                      const startDate = new Date(event.start_time);
                      const endDate = event.end_time ? new Date(event.end_time) : null;
                      const timeString = endDate
                        ? `${startDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
                        : startDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

                      return (
                        <li key={idx} className="p-4 bg-black/20 hover:bg-white/5 transition-all duration-300 rounded-2xl border border-white/5 shadow-sm group relative overflow-hidden">
                          <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-purple-400 to-indigo-500 opacity-75"></div>
                          <h4 className="font-semibold text-gray-200 text-sm leading-snug pl-2">{event.title}</h4>
                          <div className="mt-2 pl-2 flex flex-col gap-1.5 text-xs font-medium text-gray-400">
                            <span className="flex items-center gap-2">
                              <svg className="w-4 h-4 text-purple-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                              {startDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} • {timeString}
                            </span>
                            <span className="flex items-center gap-2">
                              <svg className="w-4 h-4 text-purple-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                              {event.location}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-gray-500 space-y-3">
                    <svg className="w-10 h-10 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    <p className="text-sm font-medium">No classes scheduled!</p>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Card: Deadlines */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-5 flex-1 flex flex-col min-h-0 overflow-hidden">
              <h3 className="text-sm font-bold text-gray-100 mb-4 flex items-center justify-between shrink-0">
                Upcoming Deadlines
                <span className="bg-pink-500/20 text-pink-300 border border-pink-500/30 text-[10px] px-2 py-0.5 rounded-full font-medium">Canvas Sync</span>
              </h3>
              <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                {dashboardData?.upcoming_deadlines?.length > 0 ? (
                  <ul className="space-y-3">
                    {dashboardData.upcoming_deadlines.map((assignment: any, idx: number) => {
                      const dueDate = new Date(assignment.deadline);
                      const isOverdue = dueDate < new Date();

                      return (
                        <li key={idx} className="p-4 bg-black/20 hover:bg-white/5 transition-all duration-300 rounded-2xl border border-white/5 shadow-sm flex justify-between items-center group relative overflow-hidden">
                          <div className={`absolute left-0 top-0 bottom-0 w-1 opacity-75 ${isOverdue ? 'bg-gradient-to-b from-red-500 to-orange-500' : 'bg-gradient-to-b from-pink-400 to-orange-400'}`}></div>
                          <div className="pl-2">
                            <h4 className="font-semibold text-gray-200 text-sm leading-snug">{assignment.title}</h4>
                            <p className="text-xs text-gray-400 mt-1">{assignment.module}</p>
                            <div className="mt-2.5 flex items-center justify-between">
                              <span className={`inline-flex items-center px-2 py-1 text-[10px] uppercase tracking-wider font-bold rounded-md border ${isOverdue ? "bg-red-500/10 text-red-400 border-red-500/20" : "bg-orange-500/10 text-orange-400 border-orange-500/20"
                                }`}>
                                {isOverdue ? "Overdue: " : "Due: "}
                                {dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                              </span>
                            </div>
                          </div>
                          <button onClick={() => handleMarkAsDone(assignment.id)} className="opacity-0 group-hover:opacity-100 transition-all duration-300 bg-white/5 hover:bg-green-500/20 border border-white/10 hover:border-green-500/40 text-gray-400 hover:text-green-400 p-2.5 rounded-xl shadow-lg backdrop-blur-md z-10" title="Mark as done">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-gray-500 space-y-3">
                    <svg className="w-10 h-10 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    <p className="text-sm font-medium">No upcoming deadlines!</p>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>
      )}
      {/* Settings Modal Overlay */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity">
          <div className="bg-slate-900/80 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-8 max-w-lg w-full relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-500/30 rounded-full blur-3xl"></div>
            <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-pink-500/20 rounded-full blur-3xl"></div>

            <div className="relative z-10">
              <h3 className="text-2xl font-bold text-white mb-2">Data Sync Settings</h3>
              <p className="text-sm text-gray-400 mb-6">Paste your university ICS links here to sync your dashboard.</p>

              {/* Tutorial Box */}
              <div className="mb-6 p-4 bg-white/5 border border-white/10 rounded-2xl shadow-inner">
                <h4 className="text-xs font-bold text-gray-200 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  Where to find these links
                </h4>
                <ul className="space-y-3 text-xs text-gray-400 leading-relaxed">
                  <li><strong className="text-purple-300">Timetable:</strong> Go to your university Timetable portal ➔ click <span className="text-gray-300">Subscribe / Export</span> ➔ copy the generated URL.</li>
                  <li><strong className="text-pink-300">Canvas:</strong> Go to the Canvas Calendar ➔ click <span className="text-gray-300">Calendar Feed</span> at the bottom right ➔ copy the URL.</li>
                </ul>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-purple-300 uppercase tracking-wider mb-2">
                    Timetable ICS Feed
                  </label>
                  <input
                    type="text"
                    value={timetableUrl}
                    onChange={(e) => setTimetableUrl(e.target.value)}
                    placeholder={dashboardData?.ui_settings?.timetable_placeholder || "https://timetable.your-uni.ac.uk/..."}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-pink-300 uppercase tracking-wider mb-2">
                    {dashboardData?.ui_settings?.lms_name || "LMS"} ICS Feed
                  </label>
                  <input
                    type="text"
                    value={canvasUrl}
                    onChange={(e) => setCanvasUrl(e.target.value)}
                    placeholder={dashboardData?.ui_settings?.lms_placeholder || "https://your-uni.instructure.com/..."}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-pink-500 focus:ring-1 focus:ring-pink-500 transition-all"
                  />
                </div>
              </div>

              <div className="mt-8 flex justify-end gap-3">
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="px-5 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white text-sm font-medium rounded-xl shadow-lg transition-all disabled:opacity-50"
                >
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