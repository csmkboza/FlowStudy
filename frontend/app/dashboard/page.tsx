"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/dist/client/link";

type CalendarEvent = {
  title: string;
  start_time: string;
  end_time?: string | null;
  location: string;
};

type DashboardAssignment = {
  id: number;
  title: string;
  module: string;
  deadline: string;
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
  triage_prompt?: string;
  active_assignments?: number;
  completed_assignments?: number;
  canvas_linked?: boolean;
  timetable_linked?: boolean;
  calendar_events?: CalendarEvent[];
  upcoming_deadlines?: DashboardAssignment[];
  ui_settings?: DashboardUiSettings;
};

type ChatMutation = {
  type: string;
  new_status?: string;
};

export default function Dashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<{ role: string, content: string }[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(() => searchParams.get("openSettings") === "1");
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [isUpdatingAccount, setIsUpdatingAccount] = useState(false);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<"edit" | "delete" | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [otpError, setOtpError] = useState("");
  const [isNavOpen, setIsNavOpen] = useState(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const hasFetched = useRef(false);
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);

  const handleScroll = (e: React.UIEvent) => {
    const currentScrollY = e.currentTarget.scrollTop;

    if (currentScrollY > lastScrollY && currentScrollY > 50) {
      setIsHeaderVisible(false);
    } else if (currentScrollY < lastScrollY) {
      setIsHeaderVisible(true);
    }

    setLastScrollY(currentScrollY);
  };

  interface Toast {
    id: number;
    message: string;
    type: 'success' | 'info' | 'ai';
  }
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (message: string, type: 'success' | 'info' | 'ai' = 'ai') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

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
        const data = await dashResponse.json() as DashboardData;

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
              setChatHistory([{ role: "ai", content: data.triage_prompt ?? "How can I help with your schedule and assignments?" }]);
            }
          }
        } catch (err) {
          console.error("Failed to fetch chat history:", err);
          setChatHistory([{ role: "ai", content: data.triage_prompt ?? "How can I help with your schedule and assignments?" }]);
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
    if (chatContainerRef.current) {
      const container = chatContainerRef.current;
      container.scrollTop = container.scrollHeight;
    }
  }, [chatHistory]);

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
        body: JSON.stringify({ message: chatInput, context: "Live data managed by backend" })
      });

      if (!response.ok) throw new Error("Chat failed");

      const data = await response.json() as { reply: string; mutations?: ChatMutation[] };

      setChatHistory(prev => [...prev, { role: "ai", content: data.reply }]);

      if (data.mutations && data.mutations.length > 0) {
        data.mutations.forEach((mutation) => {
          if (mutation.type === "UPDATE_TASK") {

            const statusMap: Record<string, string> = {
              'todo': 'To Do',
              'in-progress': 'In Progress',
              'completed': 'Completed'
            };

            const statusKey = mutation.new_status;
            const readableStatus = statusKey ? statusMap[statusKey] || statusKey : "the task";

            addToast(`AI Agent moved a task to ${readableStatus}`, 'ai');

            setDashboardData((prev) => {
              if (!prev) return prev;
              const isCompleting = mutation.new_status === "completed";
              return {
                ...prev,
                active_assignments: isCompleting ? Math.max(0, (prev.active_assignments ?? 0) - 1) : (prev.active_assignments ?? 0),
                completed_assignments: isCompleting ? (prev.completed_assignments ?? 0) + 1 : (prev.completed_assignments ?? 0)
              };
            });
          }
        });
      }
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
        setDashboardData((prev) => ({
          ...prev,
          upcoming_deadlines: prev?.upcoming_deadlines?.filter((a) => a.id !== assignmentId) ?? [],
          active_assignments: (prev?.active_assignments ?? 0) - 1,
          completed_assignments: (prev?.completed_assignments ?? 0) + 1,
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

  const handleUpdateProfileRequest = async () => {
    setIsUpdatingAccount(true);
    setOtpError("");
    try {
      const token = localStorage.getItem("flowstudy_token");
      const response = await fetch("http://localhost:8000/api/v1/users/me/request-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ name: editName, email: editEmail })
      });

      if (!response.ok) throw new Error("Failed to request OTP");

      setIsEditProfileOpen(false);
      setOtpPurpose("edit");
      setIsOtpModalOpen(true);
    } catch (error) {
      console.error(error);
    } finally {
      setIsUpdatingAccount(false);
    }
  };

  const handleDeleteAccountRequest = async () => {
    setOtpError("");
    try {
      const token = localStorage.getItem("flowstudy_token");
      const response = await fetch("http://localhost:8000/api/v1/users/me/request-delete", {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (!response.ok) throw new Error("Failed to request OTP");

      setIsDeleteAccountOpen(false);
      setOtpPurpose("delete");
      setIsOtpModalOpen(true);
    } catch (error) {
      console.error(error);
    }
  };

  const handleVerifyAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError("");
    const token = localStorage.getItem("flowstudy_token");

    try {
      if (otpPurpose === "edit") {
        const response = await fetch("http://localhost:8000/api/v1/users/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ name: editName, email: editEmail, code: verificationCode })
        });

        if (!response.ok) throw new Error("Invalid OTP code");
        hasFetched.current = false;
      }
      else if (otpPurpose === "delete") {
        const response = await fetch("http://localhost:8000/api/v1/users/me", {
          method: "DELETE",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ code: verificationCode })
        });

        if (!response.ok) throw new Error("Invalid OTP code");
        localStorage.removeItem("flowstudy_token");
        router.push("/login");
        return;
      }

      setIsOtpModalOpen(false);
      setVerificationCode("");
      setOtpPurpose(null);
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "An unexpected error occurred");
    }
  };

  const handleSaveSettings = async () => {
    setIsSavingSettings(true);
    setSaveSuccess(false);

    try {
      const token = localStorage.getItem("flowstudy_token");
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
      setDashboardData((prev) => ({
        ...prev,
        canvas_linked: canvasUrl !== "" ? true : prev?.canvas_linked,
        timetable_linked: timetableUrl !== "" ? true : prev?.timetable_linked
      }));

      fetch("http://localhost:8000/api/v1/dashboard/", {
        headers: { "Authorization": `Bearer ${token}` }
      }).then(res => res.json()).then(data => {
        setDashboardData(data);
      });

      setTimeout(() => {
        setSaveSuccess(false);
      }, 3000);

    } catch (err) {
      console.error(err);
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    (() => {
      const calendarEvents = dashboardData?.calendar_events ?? [];
      const upcomingDeadlines = dashboardData?.upcoming_deadlines ?? [];

      return (
    <div
      className="h-screen overflow-y-auto custom-scrollbar bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(236,72,153,0.15),rgba(255,255,255,0))] text-gray-100 p-4 md:p-8 font-sans flex flex-col justify-start"
      onScroll={handleScroll}
    >
      {/* ========================================= */}
      {/*         GLOBAL DASHBOARD HEADER           */}
      {/* ========================================= */}
      <header className={`px-6 py-4 flex justify-between items-center gap-4 border-b border-white/5 bg-slate-900/50 backdrop-blur-md sticky top-0 z-40 shadow-lg rounded-3xl mb-8 flex-shrink-0 transition-all duration-300 ease-in-out hover:shadow-2xl hover:bg-slate-900/70 hover:border-white/10
        ${isHeaderVisible ? 'translate-y-0' : '-translate-y-[150%] opacity-0'}`}
      >
        <div className="flex items-center gap-4">
          {/* Hamburger Menu Button */}
          <button
            onClick={(e) => { 
              e.stopPropagation(); 
              setIsNavOpen(true); 
            }}
            className="p-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-colors text-gray-300 hover:text-white shadow-lg"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">FlowStudy</h1>
            <p className="text-xs text-purple-400 font-medium tracking-wide uppercase">Command Center</p>
          </div>
        </div>
      </header>

      {loading ? (
        <div className="flex flex-col items-center justify-center flex-1 space-y-4">
          <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin"></div>
          <p className="text-gray-400 font-medium tracking-wide animate-pulse">Initializing Context Engine...</p>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-8 h-[calc(100vh-10rem)] min-h-[700px]">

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
                <div ref={dropdownRef} className="relative">
                  <div className="relative">
                    <button
                      onClick={(e) => { 
                        e.stopPropagation(); 
                        setIsAccountMenuOpen(!isAccountMenuOpen); 
                      }}
                      className="p-2 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </button>

                    {isAccountMenuOpen && (
                      <div className="absolute right-0 mt-3 w-72 bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl z-50 overflow-hidden flex flex-col">

                        {/* Profile Info */}
                        <div className="p-5 border-b border-white/10 bg-white/5">
                          <h4 className="text-sm font-bold text-white truncate">{dashboardData?.user_name || "Student"}</h4>
                          <p className="text-xs text-gray-400 truncate mt-0.5">{dashboardData?.user_email || "student@university.ac.uk"}</p>
                        </div>

                        {/* Integration Status */}
                        <div className="p-5 border-b border-white/10">
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">Integrations</p>
                          <div className="space-y-3.5">
                            <div className="flex justify-between items-center">
                              <span className="text-sm text-gray-300">University</span>
                              <span className="text-xs font-semibold text-white bg-white/10 px-2.5 py-1 rounded-md truncate max-w-[130px]" title={dashboardData?.university_name}>
                                {dashboardData?.university_name || "None"}
                              </span>
                            </div>

                            <div className="flex justify-between items-center">
                              <span className="text-sm text-gray-300">{dashboardData?.ui_settings?.lms_name || "LMS"} Sync</span>
                              {dashboardData?.canvas_linked ? (
                                <span className="flex items-center gap-1.5 text-xs font-bold text-green-400 uppercase tracking-wide">
                                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 shadow-[0_0_8px_rgba(74,222,128,0.8)]"></span> Active
                                </span>
                              ) : (
                                <span className="flex items-center gap-1.5 text-xs font-bold text-red-400 uppercase tracking-wide">
                                  <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span> Missing
                                </span>
                              )}
                            </div>

                            <div className="flex justify-between items-center">
                              <span className="text-sm text-gray-300">Timetable Sync</span>
                              {dashboardData?.timetable_linked ? (
                                <span className="flex items-center gap-1.5 text-xs font-bold text-green-400 uppercase tracking-wide">
                                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 shadow-[0_0_8px_rgba(74,222,128,0.8)]"></span> Active
                                </span>
                              ) : (
                                <span className="flex items-center gap-1.5 text-xs font-bold text-red-400 uppercase tracking-wide">
                                  <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span> Missing
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="p-2 flex flex-col gap-1">
                          <button
                            onClick={() => {
                              setEditName(dashboardData?.user_name || "");
                              setEditEmail(dashboardData?.user_email || "");
                              setIsEditProfileOpen(true);
                              setIsAccountMenuOpen(false);
                            }}
                            className="w-full text-left px-4 py-2.5 text-sm font-semibold text-gray-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                          >
                            Edit Profile
                          </button>
                          <button
                            onClick={handleLogout}
                            className="w-full text-left px-4 py-2.5 text-sm font-semibold text-gray-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                          >
                            Sign Out
                          </button>
                          <div className="h-px bg-white/10 my-1 mx-2"></div>
                          <button
                            onClick={() => {
                              setIsDeleteAccountOpen(true);
                              setIsAccountMenuOpen(false);
                            }}
                            className="w-full text-left px-4 py-2.5 text-sm font-bold text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl transition-colors"
                          >
                            Delete Account
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Chat Messages Area */}
            <div ref={chatContainerRef} className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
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
                <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] px-2 py-0.5 rounded-full font-medium">Uni Timetable</span>
              </h3>
              <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                {calendarEvents.length > 0 ? (
                  <ul className="space-y-3">
                    {calendarEvents.map((event: CalendarEvent, idx: number) => {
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
                <span className="bg-pink-500/20 text-pink-300 border border-pink-500/30 text-[10px] px-2 py-0.5 rounded-full font-medium">LMS Sync</span>
              </h3>
              <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                {upcomingDeadlines.length > 0 ? (
                  <ul className="space-y-3">
                    {upcomingDeadlines.map((assignment: DashboardAssignment, idx: number) => {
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity"
          onClick={() => setIsSettingsOpen(false)}>
          <div
            className="bg-slate-900/80 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-8 max-w-lg w-full relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}>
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
                  <li><strong className="text-pink-300">Assignments:</strong> Go to the LMS Calendar (e.g., Canvas, Blackboard, Moodle) ➔ click <span className="text-gray-300">Calendar Feed</span> at the bottom right ➔ copy the URL.</li>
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

              <div className="mt-8 flex justify-end items-center gap-3">
                {saveSuccess && (
                  <div className="text-sm font-semibold text-green-400 flex items-center gap-2 mr-auto bg-green-400/10 px-3 py-1.5 rounded-lg border border-green-400/20">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                    Links Saved
                  </div>
                )}

                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="px-5 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white text-sm font-bold rounded-xl shadow-lg transition-all disabled:opacity-50"
                >
                  {isSavingSettings ? "Saving..." : "Save Links"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Edit Profile Modal */}
      {isEditProfileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity"
          onClick={() => setIsEditProfileOpen(false)}
        >
          <div
            className="bg-slate-900/80 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-8 max-w-sm w-full relative"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-white mb-6">Edit Profile</h3>

            <div className="space-y-4 mb-8">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Full Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-gray-200 focus:outline-none focus:border-purple-500 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Email Address</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-gray-200 focus:outline-none focus:border-purple-500 transition-all"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setIsEditProfileOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-gray-300 hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateProfileRequest}
                disabled={isUpdatingAccount}
                className="px-4 py-2 bg-purple-500 hover:bg-purple-400 text-white text-sm font-bold rounded-xl shadow-lg transition-all"
              >
                {isUpdatingAccount ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Danger Modal */}
      {isDeleteAccountOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity"
          onClick={() => setIsDeleteAccountOpen(false)}
        >
          <div
            className="bg-slate-900 border border-red-500/30 shadow-2xl rounded-3xl p-8 max-w-md w-full relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500"></div>
            <h3 className="text-2xl font-bold text-white mb-2">Delete Account</h3>
            <p className="text-sm text-gray-400 mb-6 leading-relaxed">
              Are you absolutely sure? This action cannot be undone. This will permanently delete your account, wipe your calendar integrations, and erase all AI conversation history.
            </p>

            <div className="flex justify-end gap-3 mt-8">
              <button
                onClick={() => setIsDeleteAccountOpen(false)}
                className="px-5 py-2.5 rounded-xl text-sm font-medium text-gray-300 hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAccountRequest}
                className="px-5 py-2.5 bg-red-500 hover:bg-red-400 text-white text-sm font-bold rounded-xl shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-all"
              >
                Yes, delete everything
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Action OTP Verification Modal */}
      {isOtpModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity"
          onClick={() => {
            setIsOtpModalOpen(false);
            setVerificationCode("");
          }}
        >
          <div
            className="bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-2xl rounded-3xl p-8 max-w-sm w-full relative"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-white mb-2">Security Check</h3>
            <p className="text-sm text-gray-400 mb-6">
              {otpPurpose === "edit"
                ? "Enter the 6-digit code sent to verify these profile changes."
                : "Enter the 6-digit code sent to your email to confirm deletion."}
            </p>

            {otpError && (
              <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm text-center">
                {otpError}
              </div>
            )}

            <form onSubmit={handleVerifyAction}>
              <input
                type="text"
                required
                maxLength={6}
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-4 mb-6 text-2xl tracking-[0.5em] text-center text-white focus:outline-none focus:border-purple-500 transition-all font-mono placeholder-gray-700"
                placeholder="000000"
              />

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsOtpModalOpen(false);
                    setVerificationCode("");
                  }}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-gray-300 hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verificationCode.length !== 6}
                  className="px-4 py-2 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 text-white text-sm font-bold rounded-xl shadow-lg transition-all disabled:opacity-50"
                >
                  Verify & Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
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
            {/* Drawer Header */}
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

            {/* Navigation Links */}
            <nav className="flex flex-col gap-2 flex-1">
              <Link
                href="/dashboard"
                onClick={() => setIsNavOpen(false)}
                className="flex items-center gap-3 px-4 py-3 rounded-xl bg-purple-500/20 text-purple-300 font-semibold border border-purple-500/30 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
                Dashboard
              </Link>

              <Link
                href="/assignments"
                className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-white/5 text-gray-300 hover:text-white font-medium transition-colors border border-transparent hover:border-white/10"
              >
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
                Kanban Board
              </Link>

              <Link
                href="/timetable"
                className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-white/5 text-gray-300 hover:text-white font-medium transition-colors border border-transparent hover:border-white/10"
              >
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                Master Timetable
              </Link>
            </nav>

            {/* Optional Footer graphic/info */}
            <div className="mt-auto pt-6 border-t border-white/10">
              <div className="text-[10px] text-gray-500 uppercase tracking-widest text-center font-bold">
                FlowStudy Engine v1.0
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Global Glassmorphism Toast Container */}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`flex items-center gap-3 px-4 py-3 rounded-2xl border backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.4)] pointer-events-auto animate-[slideIn_0.3s_ease-out] transition-all
              ${toast.type === 'ai'
                ? 'bg-purple-900/40 border-purple-500/30 text-purple-100'
                : toast.type === 'success'
                  ? 'bg-green-900/40 border-green-500/30 text-green-100'
                  : 'bg-blue-900/40 border-blue-500/30 text-blue-100'
              }`}
          >
            {/* Glowing Icon */}
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-inner
              ${toast.type === 'ai'
                ? 'bg-purple-500/20 text-purple-400 shadow-purple-500/20'
                : toast.type === 'success'
                  ? 'bg-green-500/20 text-green-400 shadow-green-500/20'
                  : 'bg-blue-500/20 text-blue-400 shadow-blue-500/20'
              }`}>
              {toast.type === 'ai' ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
              ) : toast.type === 'success' ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              )}
            </div>

            <p className="text-sm font-semibold tracking-wide pr-2">{toast.message}</p>
          </div>
        ))}
      </div>
    </div>
      );
    })()
  );
}