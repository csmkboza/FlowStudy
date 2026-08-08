"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/link";

// --- Types ---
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

type UserProfile = {
  name: string;
  email: string;
  level: number;
  xp: number;
  theme: string;
  ics_url?: string;
  course?: string;
};

type UniversityOption = {
  id?: string;
  name: string;
};

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'info' | 'ai' | 'error';
}

// --- Constants & Helpers ---
export const getRankTitle = (level: number): string => {
  if (level >= 35) return "Void Walker";
  if (level >= 20) return "Grandmaster";
  if (level >= 10) return "Architect";
  if (level >= 5) return "Scholar";
  return "Novice";
};

const LOADING_MESSAGES = [
  "Syncing your schedule, deadlines, and AI context...",
  "Mapping your classes into a cleaner command center...",
  "Tuning the study dashboard for your next session...",
  "Pulling in assignments, timetables, and task momentum...",
  "Preparing your FlowStudy workspace for action...",
];

const OTHER_UNIVERSITY = {
  id: "other",
  name: "Other / Not Listed",
};

const isUniversityEmail = (email: string) => /@.+\.ac\.uk$/i.test(email.trim());

// --- Main Component ---
export default function Dashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  
  // App States
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  
  // Chat States
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<{ role: string, content: string }[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<"online" | "overloaded" | "offline">("online");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  
  // Modals & Navigation
  const [isSettingsOpen, setIsSettingsOpen] = useState(() => searchParams.get("openSettings") === "1");
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [showArenaSetup, setShowArenaSetup] = useState(false);
  const [showRankModal, setShowRankModal] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  
  // Settings & Forms
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  
  // Profile Edits & Deletions
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editEmailError, setEditEmailError] = useState("");
  const [editUniversity, setEditUniversity] = useState("");
  const [isUpdatingAccount, setIsUpdatingAccount] = useState(false);
  const [universities, setUniversities] = useState<UniversityOption[]>([]);
  
  // OTP States
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<"edit" | "delete" | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [otpError, setOtpError] = useState("");

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [currentTheme, setCurrentTheme] = useState("default");
  
  // Arena State
  const [arenaConfig, setArenaConfig] = useState({ module: "", topics: "", diff: "medium", isCustomModule: false });
  const [availableModules, setAvailableModules] = useState<string[]>([]);
  
  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasFetched = useRef(false);

  // Sync theme on mount
  useEffect(() => {
    const activeTheme = document.documentElement.getAttribute('data-theme') || 'default';
    setCurrentTheme(activeTheme);
  }, []);

  const addToast = (message: string, type: 'success' | 'info' | 'ai' | 'error' = 'ai') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const currentScrollY = e.currentTarget.scrollTop;
    if (currentScrollY > 100 && currentScrollY > lastScrollY) {
      setIsHeaderVisible(false);
    } else {
      setIsHeaderVisible(true);
    }
    setLastScrollY(currentScrollY);
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!loading) {
      setLoadingMessageIndex(0);
      return;
    }
    const intervalId = window.setInterval(() => {
      setLoadingMessageIndex((currentIndex) => (currentIndex + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(intervalId);
  }, [loading]);

  useEffect(() => {
    const fetchUniversities = async () => {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      if (!token) return;
      try {
        const response = await fetch("http://localhost:8000/api/v1/users/universities", {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (!response.ok) throw new Error("Failed to load universities");
        const data = await response.json() as UniversityOption[];
        setUniversities([...data, OTHER_UNIVERSITY]);
      } catch (error) {
        console.error("Error fetching universities:", error);
        setUniversities([OTHER_UNIVERSITY]);
      }
    };
    fetchUniversities();
  }, []);

  useEffect(() => {
    if (hasFetched.current) return;
    hasFetched.current = true;

    // Fast SWR Load from Cache
    const cachedData = localStorage.getItem("flowstudy_dashboard");
    if (cachedData) {
      try {
        setDashboardData(JSON.parse(cachedData));
        setLoading(false);
      } catch(e) {}
    }

    const fetchDashboard = async (token: string) => {
      try {
        // Protect API Rate limits by intercepting reload spam
        const hasTriage = sessionStorage.getItem("flowstudy_triage_done") === "true";

        const dashResponse = await fetch("http://localhost:8000/api/v1/dashboard/", {
          headers: { 
            "Authorization": `Bearer ${token}`,
            "X-Client-Has-Triage": hasTriage ? "true" : "false"
          }
        });

        if (dashResponse.status === 401) {
          handleLogout();
          return;
        }

        if (!dashResponse.ok) throw new Error(`HTTP error! status: ${dashResponse.status}`);
        const data = await dashResponse.json() as DashboardData;

        if (!data.university_name) {
          router.push("/onboarding");
          return;
        }

        // Cache fresh data and update UI
        localStorage.setItem("flowstudy_dashboard", JSON.stringify(data));
        setDashboardData(data);
        setLoading(false);

        // Smart extraction of modules for the Arena
        const extractedModules = Array.from(new Set([
          ...(data.upcoming_deadlines?.map(d => d.module) || []),
          ...(data.calendar_events?.map(e => {
            const parts = e.title.split('-');
            return parts[0].trim();
          }) || [])
        ])).filter(Boolean);
        setAvailableModules(extractedModules);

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
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else if (data.triage_prompt) {
              setChatHistory([{ role: "ai", content: data.triage_prompt }]);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else {
              setChatHistory([{ role: "ai", content: "How can I help with your schedule and assignments today?" }]);
              setAiStatus("online");
            }
          } else if (historyResponse.status === 429 || historyResponse.status === 500) {
            setAiStatus("overloaded");
            setChatHistory([{ role: "ai", content: "My circuits are currently overloaded due to high traffic! Please give me a moment to cool down before chatting." }]);
          }
        } catch (err) {
          console.error("Failed to fetch chat history:", err);
          setAiStatus("offline");
          setChatHistory([{ role: "ai", content: data.triage_prompt ?? "How can I help with your schedule and assignments?" }]);
        }
      } catch (err) {
        console.error("Failed to fetch dashboard:", err);
      } finally {
        setLoading(false);
      }
    };

    const fetchUserProfile = async () => {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
      if (!token) {
        setIsAuthChecking(false);
        router.push("/login");
        return;
      }
      try {
        const res = await fetch("http://localhost:8000/api/v1/users/me", {
          method: "GET",
          headers: { "Authorization": `Bearer ${token}` }
        });

        if (res.ok) {
          const userData = await res.json();
          setUser(userData);
          
          // Theme Race-Condition Fix
          const localTheme = localStorage.getItem('flowstudy_theme') || 'default';
          if (userData.theme && userData.theme !== 'default' && userData.theme !== localTheme) {
            // DB has a defined custom theme, sync it down
            localStorage.setItem('flowstudy_theme', userData.theme);
            document.documentElement.setAttribute("data-theme", userData.theme);
            setCurrentTheme(userData.theme);
          } else if (localTheme !== 'default' && (!userData.theme || userData.theme === 'default')) {
            // Local has a custom theme but DB is empty/default, sync it up
            document.documentElement.setAttribute("data-theme", localTheme);
            setCurrentTheme(localTheme);
            fetch("http://localhost:8000/api/v1/users/settings", { 
              method: "PUT", 
              headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
              body: JSON.stringify({ theme: localTheme }) 
            }).catch(e => console.error(e));
          } else {
            setCurrentTheme(localTheme);
          }

          await fetchDashboard(token);
        } else {
          handleLogout();
        }
      } catch (error) {
        console.error("Error fetching profile:", error);
      } finally {
        setIsAuthChecking(false);
      }
    };

    fetchUserProfile();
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
    const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");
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

      if (!response.ok) {
        if (response.status === 429 || response.status === 500) {
          setAiStatus("overloaded");
          setChatHistory(prev => [...prev, { role: "ai", content: "My circuits are currently overloaded! Google AI's rate limits have been reached. Please give me about 30 seconds to cool down before sending another message." }]);
          setTimeout(() => setAiStatus("online"), 30000);
          return;
        }
        throw new Error("Chat failed");
      }
      
      setAiStatus("online");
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
      setAiStatus("offline");
      setChatHistory(prev => [...prev, { role: "ai", content: "I'm having trouble connecting to the network right now. Please try again later." }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleMarkAsDone = async (assignmentId: number) => {
    const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");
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
        addToast("Assignment marked as complete", "success");
      }
    } catch (error) {
      console.error("Failed to mark assignment as done:", error);
      addToast("Failed to update assignment status", "error");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("flowstudy_token");
    localStorage.removeItem("token");
    localStorage.removeItem("access_token");
    localStorage.removeItem("flowstudy_dashboard");
    sessionStorage.removeItem("flowstudy_triage_done");
    setUser(null);
    router.push("/login");
  };

  const handleUpdateProfileRequest = async () => {
    setIsUpdatingAccount(true);
    setOtpError("");
    setEditEmailError("");
    try {
      if (!hasProfileChanges) {
        setIsEditProfileOpen(false);
        return;
      }
      if (editEmail.trim() && !isUniversityEmail(editEmail)) {
        setEditEmailError("Use a valid university email ending in .ac.uk.");
        addToast("Email must end in .ac.uk", "error");
        return;
      }
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");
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
      addToast(error instanceof Error ? error.message : "Failed to request profile update", "error");
      setEditEmailError("We could not send a verification code to that email.");
    } finally {
      setIsUpdatingAccount(false);
    }
  };

  const handleDeleteAccountRequest = async () => {
    setOtpError("");
    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");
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
      addToast(error instanceof Error ? error.message : "Failed to start account deletion", "error");
    }
  };

  const handleVerifyAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError("");
    const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");

    try {
      if (otpPurpose === "edit") {
        const profileResponse = await fetch("http://localhost:8000/api/v1/users/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ name: editName, email: editEmail, code: verificationCode })
        });
        if (!profileResponse.ok) {
          const errorData = await profileResponse.json().catch(() => null);
          const detailText = Array.isArray(errorData?.detail)
            ? errorData.detail.map((item: { loc?: string[]; msg?: string }) => item.msg).join(" ")
            : errorData?.detail || "Profile update failed";
          if (String(detailText).toLowerCase().includes("email")) {
            setEditEmailError("Use a valid university email ending in .ac.uk.");
          }
          throw new Error(detailText);
        }

        if (editUniversity.trim() && editUniversity.trim() !== currentProfileUniversity) {
          const universityResponse = await fetch("http://localhost:8000/api/v1/users/me/university", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
            body: JSON.stringify({ university_name: editUniversity.trim() })
          });
          if (!universityResponse.ok) throw new Error("Failed to update university");
        }

        hasFetched.current = false;
        addToast("Profile updated successfully", "success");
      }
      else if (otpPurpose === "delete") {
        const response = await fetch("http://localhost:8000/api/v1/users/me", {
          method: "DELETE",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ code: verificationCode })
        });
        if (!response.ok) throw new Error("Invalid OTP code");
        addToast("Account deleted successfully", "success");
        handleLogout();
        return;
      }

      setIsOtpModalOpen(false);
      setVerificationCode("");
      setOtpPurpose(null);

      if (otpPurpose === "edit") {
        setDashboardData((prev) => prev ? { ...prev, university_name: editUniversity.trim() || prev.university_name } : prev);
      }
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "An unexpected error occurred");
      addToast(error instanceof Error ? error.message : "An unexpected error occurred", "error");
    }
  };

  const handleSaveSettings = async () => {
    setIsSavingSettings(true);
    setSaveSuccess(false);

    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");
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
      addToast("Sync links saved successfully", "success");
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

      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error(err);
      addToast(err instanceof Error ? err.message : "Failed to save links", "error");
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveTheme = async () => {
    try {
      const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token");
      
      localStorage.setItem('flowstudy_theme', currentTheme);

      await fetch("http://localhost:8000/api/v1/users/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ theme: currentTheme })
      });
      addToast("Appearance saved", "success");
    } catch (e) {
      console.error("Failed to save theme", e);
    }
    setIsThemeModalOpen(false);
  };

  const displayName = (user?.name || dashboardData?.user_name || "Student").trim();
  const firstName = displayName.split(/\s+/)[0] || "Student";
  const userLevel = user?.level ?? 1;
  const userXp = user?.xp ?? 0;
  const rankTitle = getRankTitle(userLevel);
  const currentProfileName = (dashboardData?.user_name || user?.name || "").trim();
  const currentProfileEmail = (dashboardData?.user_email || user?.email || "").trim();
  const currentProfileUniversity = (dashboardData?.university_name || "").trim();
  const hasProfileChanges =
    editName.trim() !== currentProfileName ||
    editEmail.trim() !== currentProfileEmail ||
    editUniversity.trim() !== currentProfileUniversity;
  const isEditEmailInvalid = Boolean(editEmailError) || (editEmail.trim().length > 0 && !isUniversityEmail(editEmail));

  // --- Loading State ---
  if (isAuthChecking || !user || loading) {
    return (
      <div className="h-screen overflow-hidden bg-theme-main text-theme-text font-sans flex items-center justify-center relative transition-colors duration-500">
        <div className="theme-effect-bg"></div>
        <div className="flex flex-col items-center justify-center space-y-5 text-center z-10">
          <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-theme-primary/20 blur-2xl animate-pulse"></div>
            <div className="w-14 h-14 rounded-full border-4 border-theme-primary/25 border-t-theme-primary animate-spin shadow-xp-glow"></div>
          </div>
          <div className="space-y-1">
            <p className="text-theme-text font-semibold tracking-wide">Loading your command center</p>
            <p className="text-theme-muted text-sm font-medium tracking-wide animate-pulse">
              {LOADING_MESSAGES[loadingMessageIndex]}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const calendarEvents = dashboardData?.calendar_events ?? [];
  const upcomingDeadlines = dashboardData?.upcoming_deadlines ?? [];

  // --- Main Render ---
  return (
    <div
      className="h-screen overflow-y-auto custom-scrollbar bg-theme-main text-theme-text font-sans flex flex-col justify-start relative transition-colors duration-500"
      onScroll={handleScroll}
    >
      <div className="theme-effect-bg"></div>

      {/* GLOBAL DASHBOARD HEADER */}
      <header className={`px-6 py-4 flex justify-between items-center gap-6 glass-panel !rounded-none !border-x-0 !border-t-0 sticky top-0 z-40 mb-8 transition-all duration-500 ease-out ${isHeaderVisible ? "translate-y-0 opacity-100" : "-translate-y-[120%] opacity-0 pointer-events-none"}`}>
        <div className="flex items-center gap-4 shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsNavOpen(true);
            }}
            className="flex-shrink-0 p-2.5 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text shadow-sm active:scale-95 !rounded-xl"
            aria-label="Open navigation menu"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div>
            <h1 className="text-2xl font-extrabold text-theme-text tracking-tight">
              Welcome back, {firstName}
            </h1>
            <p className="text-xs text-theme-primary font-medium tracking-wide uppercase">Command Center</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          
          {/* Smart Sync Indicator */}
          <button
            onClick={() => setIsSettingsOpen(true)}
            className={`hidden sm:flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl glass-panel shadow-sm transition-all hover:brightness-110 active:scale-95 ${
              dashboardData?.canvas_linked && dashboardData?.timetable_linked 
                ? 'text-green-500 !border-green-500/30' 
                : 'text-amber-500 !border-amber-500/30'
            }`}
          >
            <span className="relative flex h-2 w-2">
              {!(dashboardData?.canvas_linked && dashboardData?.timetable_linked) && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              )}
              <span className={`relative inline-flex rounded-full h-2 w-2 ${dashboardData?.canvas_linked && dashboardData?.timetable_linked ? 'bg-green-500' : 'bg-amber-500'}`}></span>
            </span>
            {dashboardData?.canvas_linked && dashboardData?.timetable_linked ? 'Feeds Synced' : 'Sync Required'}
          </button>

          <button
            onClick={() => setShowArenaSetup(true)}
            className="px-4 py-2 bg-theme-primary text-[var(--btn-text)] text-sm font-bold rounded-theme shadow-xp-glow hover:opacity-90 active:scale-95 transition-all"
          >
            Enter Arena
          </button>
        </div>

        <div className="flex-1 max-w-md flex flex-col justify-center hidden sm:flex">
          <div className="flex justify-between items-end mb-1">
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-6 h-6 rounded-theme bg-theme-primary/20 border border-theme-primary/50">
                <span className="text-xs font-bold text-theme-primary">{userLevel}</span>
              </div>
              <button
                onClick={() => setShowRankModal(true)}
                className="text-xs font-bold text-theme-muted hover:text-theme-text hover:underline decoration-theme-primary underline-offset-4 transition-all"
              >
                {rankTitle}
              </button>
            </div>
            <div className="text-right">
              <span className="text-xs font-bold text-theme-primary">{userXp}</span>
              <span className="text-[10px] text-theme-muted font-medium ml-1">/ {userLevel * 100} XP</span>
            </div>
          </div>

          <div className="h-3 w-full bg-black/40 shadow-inner rounded-full border border-theme-border">
            <div
              className="h-full transition-all duration-1000 ease-out bg-xp-gradient shadow-xp-glow rounded-full"
              style={{ width: `${Math.min(100, (userXp / (userLevel * 100)) * 100)}%` }}
            ></div>
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-8 h-[calc(100vh-10rem)] min-h-[700px] z-10 px-4 md:px-8">

        {/* LEFT COLUMN: THE GLASS CHAT UI */}
        <div className="lg:col-span-2 flex flex-col glass-panel overflow-hidden relative">
          <div className="absolute top-0 left-0 right-0 h-1 bg-xp-gradient"></div>

          {/* Chat Header */}
          <div className="px-6 py-4 border-b border-theme-border bg-black/10 backdrop-blur-md z-10 flex justify-between items-center shrink-0">
            <h2 className="text-xl font-bold text-theme-text">
              FlowStudy Assistant
            </h2>
            <div className="flex items-center gap-3">
              <span className={`flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors duration-500 ${
                aiStatus === 'online' 
                  ? 'text-green-500 bg-green-500/10 border-green-500/20 shadow-[0_0_10px_rgba(34,197,94,0.2)]'
                  : aiStatus === 'overloaded'
                    ? 'text-amber-500 bg-amber-500/10 border-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                    : 'text-red-500 bg-red-500/10 border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.2)]'
              }`}>
                <span className={`w-2 h-2 rounded-full ${
                  aiStatus === 'online' ? 'bg-green-500 animate-pulse' 
                  : aiStatus === 'overloaded' ? 'bg-amber-500 animate-pulse' 
                  : 'bg-red-500'
                }`}></span>
                {aiStatus === 'online' ? 'AI Online' : aiStatus === 'overloaded' ? 'AI Overloaded' : 'AI Offline'}
              </span>

              {/* Account Menu */}
              <div ref={dropdownRef} className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsAccountMenuOpen(!isAccountMenuOpen);
                  }}
                  className="p-2 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text active:scale-95 !rounded-full"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </button>

                {isAccountMenuOpen && (
                  <div className="absolute right-0 mt-3 w-72 glass-panel z-50 overflow-hidden flex flex-col animate-fade-in-up">
                    <div className="p-5 border-b border-theme-border bg-black/10">
                      <h4 className="text-sm font-bold text-theme-text truncate">{dashboardData?.user_name || "Student"}</h4>
                      <p className="text-xs text-theme-muted truncate mt-0.5">{dashboardData?.user_email || "student@university.ac.uk"}</p>
                    </div>

                    <div className="p-5 border-b border-theme-border">
                      <p className="text-[10px] font-bold text-theme-muted uppercase tracking-widest mb-4">Integrations</p>
                      <div className="space-y-3.5">
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-theme-text">University</span>
                          <span className="text-xs font-semibold text-theme-text bg-black/20 border border-theme-border px-2.5 py-1 rounded-md truncate max-w-[130px]" title={dashboardData?.university_name}>
                            {dashboardData?.university_name || "None"}
                          </span>
                        </div>
                        {/* New Course Details Block */}
                        <div className="flex justify-between items-center mt-3">
                          <span className="text-sm text-theme-text">Program</span>
                          <span className="text-xs font-semibold text-theme-text bg-black/20 border border-theme-border px-2.5 py-1 rounded-md truncate max-w-[130px]" title={user?.course || "Not set"}>
                            {user?.course || "Not set"}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-theme-text">{dashboardData?.ui_settings?.lms_name || "LMS"} Sync</span>
                          {dashboardData?.canvas_linked ? (
                            <span className="flex items-center gap-1.5 text-xs font-bold text-green-500 uppercase tracking-wide">
                              <span className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]"></span> Active
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 text-xs font-bold text-red-500 uppercase tracking-wide">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span> Missing
                            </span>
                          )}
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-theme-text">Timetable Sync</span>
                          {dashboardData?.timetable_linked ? (
                            <span className="flex items-center gap-1.5 text-xs font-bold text-green-500 uppercase tracking-wide">
                              <span className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]"></span> Active
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 text-xs font-bold text-red-500 uppercase tracking-wide">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span> Missing
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-2 flex flex-col gap-1">
                      <button
                        onClick={() => {
                          setEditName(dashboardData?.user_name || "");
                          setEditEmail(dashboardData?.user_email || "");
                          setEditUniversity(dashboardData?.university_name || "");
                          setIsEditProfileOpen(true);
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold text-theme-muted hover:text-theme-text hover:bg-black/20 rounded-xl transition-colors"
                      >
                        Edit Profile
                      </button>
                      <button
                        onClick={handleLogout}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold text-theme-muted hover:text-theme-text hover:bg-black/20 rounded-xl transition-colors"
                      >
                        Sign Out
                      </button>
                      <div className="h-px bg-theme-border my-1 mx-2"></div>
                      <button
                        onClick={() => {
                          setIsDeleteAccountOpen(true);
                          setIsAccountMenuOpen(false);
                        }}
                        className="w-full text-left px-4 py-2.5 text-sm font-bold text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
                      >
                        Delete Account
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Chat Messages Area */}
          <div ref={chatContainerRef} className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
            {chatHistory.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] md:max-w-[75%] p-4 shadow-lg prose prose-sm ${msg.role === "user"
                  ? "bg-theme-primary text-[var(--btn-text)] rounded-2xl rounded-tr-sm backdrop-blur-md shadow-xp-glow prose-invert prose-p:leading-relaxed"
                  : "glass-panel !rounded-2xl !rounded-tl-sm prose-invert prose-p:leading-relaxed prose-a:text-theme-primary prose-strong:text-theme-primary"
                  }`}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>
              </div>
            ))}
            {isChatLoading && (
              <div className="flex justify-start">
                <div className="glass-panel !rounded-2xl !rounded-tl-sm p-4 flex gap-2 items-center h-[52px]">
                  <span className="w-2 h-2 bg-theme-primary rounded-full animate-bounce"></span>
                  <span className="w-2 h-2 bg-theme-primary rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></span>
                  <span className="w-2 h-2 bg-theme-primary rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input Area */}
          <div className="p-4 bg-black/20 backdrop-blur-lg border-t border-theme-border shrink-0">
            <div className="relative flex items-center max-w-4xl mx-auto">
              <textarea
                ref={textareaRef}
                rows={1}
                value={chatInput}
                disabled={isChatLoading || aiStatus === "overloaded"}
                onChange={handleInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={aiStatus === "overloaded" ? "AI is cooling down. Please wait..." : "Ask about your assignments, schedule, or study plans..."}
                className="w-full bg-black/40 border border-theme-border rounded-2xl pl-5 pr-14 py-4 text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner resize-none max-h-32 overflow-y-auto custom-scrollbar disabled:opacity-50"
              />
              <button
                onClick={handleSendMessage}
                disabled={isChatLoading || !chatInput.trim() || aiStatus === "overloaded"}
                className="absolute right-3 top-1/2 -translate-y-1/2 bg-theme-primary text-[var(--btn-text)] p-2.5 rounded-xl shadow-xp-glow transition-all hover:opacity-90 disabled:opacity-50 disabled:grayscale active:scale-95"
              >
                <svg className="w-5 h-5 ml-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: STATS, CLASSES, DEADLINES */}
        <div className="flex flex-col gap-6 h-full">
          {/* Top Card: Quick Stats */}
          <div className="glass-panel p-5 flex justify-around items-center text-center shrink-0">
            <div>
              <h3 className="text-3xl font-extrabold text-theme-primary">{dashboardData?.active_assignments || 0}</h3>
              <p className="text-[10px] text-theme-muted mt-1 uppercase tracking-wider font-semibold">Active</p>
            </div>
            <div className="w-px h-10 bg-theme-border"></div>
            <div>
              <h3 className="text-3xl font-extrabold text-theme-primary">{dashboardData?.calendar_events?.length || 0}</h3>
              <p className="text-[10px] text-theme-muted mt-1 uppercase tracking-wider font-semibold">Classes</p>
            </div>
          </div>

          {/* Middle Card: Classes */}
          <div className="glass-panel p-5 flex-1 flex flex-col min-h-0 overflow-hidden">
            <h3 className="text-sm font-bold text-theme-text mb-4 flex items-center justify-between shrink-0">
              Upcoming Classes
              <span className="bg-theme-primary/20 text-theme-primary border border-theme-primary/30 text-[10px] px-2 py-0.5 rounded-full font-medium">Uni Timetable</span>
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
                      <li key={idx} className="p-4 bg-black/20 hover:bg-black/40 transition-all duration-300 rounded-2xl border border-theme-border shadow-sm group relative overflow-hidden">
                        <div className="absolute left-0 top-0 bottom-0 w-1 bg-xp-gradient opacity-75"></div>
                        <h4 className="font-semibold text-theme-text text-sm leading-snug pl-2">{event.title}</h4>
                        <div className="mt-2 pl-2 flex flex-col gap-1.5 text-xs font-medium text-theme-muted">
                          <span className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-theme-primary/70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                            {startDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} • {timeString}
                          </span>
                          <span className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-theme-primary/70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                            {event.location}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-theme-muted space-y-3">
                  <svg className="w-10 h-10 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  <p className="text-sm font-medium">No classes scheduled!</p>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Card: Deadlines */}
          <div className="glass-panel p-5 flex-1 flex flex-col min-h-0 overflow-hidden">
            <h3 className="text-sm font-bold text-theme-text mb-4 flex items-center justify-between shrink-0">
              Upcoming Deadlines
              <span className="bg-theme-accent/20 text-theme-accent border border-theme-accent/30 text-[10px] px-2 py-0.5 rounded-full font-medium">LMS Sync</span>
            </h3>
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
              {upcomingDeadlines.length > 0 ? (
                <ul className="space-y-3">
                  {upcomingDeadlines.map((assignment: DashboardAssignment, idx: number) => {
                    const dueDate = new Date(assignment.deadline);
                    const isOverdue = dueDate < new Date();

                    return (
                      <li key={idx} className="p-4 bg-black/20 hover:bg-black/40 transition-all duration-300 rounded-2xl border border-theme-border shadow-sm flex justify-between items-center group relative overflow-hidden">
                        <div className={`absolute left-0 top-0 bottom-0 w-1 opacity-75 ${isOverdue ? 'bg-red-500' : 'bg-theme-accent'}`}></div>
                        <div className="pl-2">
                          <h4 className="font-semibold text-theme-text text-sm leading-snug">{assignment.title}</h4>
                          <p className="text-xs text-theme-muted mt-1">{assignment.module}</p>
                          <div className="mt-2.5 flex items-center justify-between">
                            <span className={`inline-flex items-center px-2 py-1 text-[10px] uppercase tracking-wider font-bold rounded-md border ${isOverdue ? "bg-red-500/10 text-red-500 border-red-500/20" : "bg-orange-500/10 text-orange-500 border-orange-500/20"}`}>
                              {isOverdue ? "Overdue: " : "Due: "}
                              {dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                            </span>
                          </div>
                        </div>
                        <button onClick={() => handleMarkAsDone(assignment.id)} className="opacity-0 group-hover:opacity-100 transition-all duration-300 glass-panel hover:brightness-110 text-theme-muted hover:text-green-500 !border-theme-border hover:!border-green-500/40 p-2.5 !rounded-xl shadow-lg z-10 active:scale-95" title="Mark as done">
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-theme-muted space-y-3">
                  <svg className="w-10 h-10 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  <p className="text-sm font-medium">No upcoming deadlines!</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================= */}
      {/*        ROOT LEVEL PORTALS & MODALS        */}
      {/* ========================================= */}
      
      {/* Global Glassmorphism Toast Container */}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`flex items-center gap-3 px-4 py-3 rounded-2xl border backdrop-blur-xl shadow-2xl pointer-events-auto animate-[slideIn_0.3s_ease-out] transition-all
        ${toast.type === 'ai'
                ? 'bg-theme-panel/90 border-theme-primary/30 text-theme-text'
                : toast.type === 'success'
                  ? 'bg-green-900/40 border-green-500/30 text-green-100'
                  : toast.type === 'error'
                    ? 'bg-red-900/40 border-red-500/30 text-red-100'
                    : 'bg-blue-900/40 border-blue-500/30 text-blue-100'
              }`}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-inner
        ${toast.type === 'ai'
                ? 'bg-theme-primary/20 text-theme-primary shadow-theme-primary/20'
                : toast.type === 'success'
                  ? 'bg-green-500/20 text-green-400 shadow-green-500/20'
                  : toast.type === 'error'
                    ? 'bg-red-500/20 text-red-400 shadow-red-500/20'
                    : 'bg-blue-500/20 text-blue-400 shadow-blue-500/20'
              }`}>
              {toast.type === 'ai' ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
              ) : toast.type === 'success' ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              ) : toast.type === 'error' ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86l-7.2 12.5A2 2 0 004.81 19h14.38a2 2 0 001.72-2.64l-7.2-12.5a2 2 0 00-3.42 0z" /></svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              )}
            </div>
            <p className="text-sm font-semibold tracking-wide pr-2">{toast.message}</p>
          </div>
        ))}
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
              <button onClick={() => setIsNavOpen(false)} className="p-2 glass-panel hover:brightness-110 !rounded-lg text-theme-muted hover:text-theme-text transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Navigation Links */}
            <nav className="flex flex-col gap-2 flex-1">
              <Link href="/dashboard" onClick={() => setIsNavOpen(false)} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-theme-primary/20 text-theme-primary font-semibold border border-theme-primary/30 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
                Dashboard
              </Link>
              <Link href="/assignments" className="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-black/20 text-theme-text font-medium transition-colors border border-transparent hover:border-theme-border">
                <svg className="w-5 h-5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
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
                  setIsThemeModalOpen(true);
                  setIsNavOpen(false);
                }}
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-theme-text hover:bg-black/20 rounded-xl transition-all w-full text-left border border-transparent hover:border-theme-border"
              >
                <svg className="w-5 h-5 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" /></svg>
                Appearance
              </button>
              <button
                onClick={() => {
                  handleLogout();
                  setIsNavOpen(false);
                }}
                className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-red-500 hover:bg-red-500/10 rounded-xl transition-all w-full text-left border border-transparent hover:border-red-500/30"
              >
                <svg className="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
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

      {/* Data Sync Modal Overlay */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={() => setIsSettingsOpen(false)}>
          <div className="glass-panel p-8 max-w-lg w-full relative overflow-hidden animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <div className="relative z-10">
              <h3 className="text-2xl font-bold text-theme-text mb-2">Data Sync Settings</h3>
              <p className="text-sm text-theme-muted mb-6">Paste your university ICS links here to sync your dashboard.</p>

              <div className="mb-6 p-4 glass-panel !rounded-xl !bg-black/20 shadow-inner">
                <h4 className="text-xs font-bold text-theme-text uppercase tracking-wider mb-3 flex items-center gap-2">
                  <svg className="w-4 h-4 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  Where to find these links
                </h4>
                <ul className="space-y-3 text-xs text-theme-muted leading-relaxed">
                  <li><strong className="text-theme-primary">Timetable:</strong> Go to your university Timetable portal ➔ click <span className="text-theme-text">Subscribe / Export</span> ➔ copy the generated URL.</li>
                  <li><strong className="text-theme-accent">Assignments:</strong> Go to the LMS Calendar (e.g., Canvas, Blackboard, Moodle) ➔ click <span className="text-theme-text">Calendar Feed</span> at the bottom right ➔ copy the URL.</li>
                </ul>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-theme-primary uppercase tracking-wider mb-2">Timetable ICS Feed</label>
                  <input type="text" value={timetableUrl} onChange={(e) => setTimetableUrl(e.target.value)} placeholder={dashboardData?.ui_settings?.timetable_placeholder || "https://timetable.your-uni.ac.uk/..."} className="w-full bg-black/40 border border-theme-border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-theme-accent uppercase tracking-wider mb-2">{dashboardData?.ui_settings?.lms_name || "LMS"} ICS Feed</label>
                  <input type="text" value={canvasUrl} onChange={(e) => setCanvasUrl(e.target.value)} placeholder={dashboardData?.ui_settings?.lms_placeholder || "https://your-uni.instructure.com/..."} className="w-full bg-black/40 border border-theme-border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-accent focus:ring-1 focus:ring-theme-accent transition-all shadow-inner" />
                </div>
              </div>

              <div className="mt-8 flex justify-end items-center gap-3">
                {saveSuccess && (
                  <div className="text-sm font-semibold text-green-500 flex items-center gap-2 mr-auto bg-green-500/10 px-3 py-1.5 rounded-lg border border-green-500/20">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg> Links Saved
                  </div>
                )}
                <button onClick={() => setIsSettingsOpen(false)} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:text-theme-text hover:bg-black/20 transition-colors">Cancel</button>
                <button onClick={handleSaveSettings} disabled={isSavingSettings} className="px-5 py-2.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 active:scale-95">
                  {isSavingSettings ? "Saving..." : "Save Links"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {isEditProfileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={() => setIsEditProfileOpen(false)}>
          <div className="glass-panel p-8 max-w-sm w-full relative animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-theme-text mb-6">Edit Profile</h3>
            <div className="space-y-4 mb-8">
              <div>
                <label className="block text-xs font-semibold text-theme-muted uppercase tracking-wider mb-2">Full Name</label>
                <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full bg-black/40 border border-theme-border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none focus:border-theme-primary transition-all shadow-inner" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-theme-muted uppercase tracking-wider mb-2">Email Address</label>
                <input type="email" value={editEmail} onChange={(e) => { setEditEmail(e.target.value); if (editEmailError) setEditEmailError(""); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${isEditEmailInvalid ? "border-red-500/40 bg-red-500/5 focus:border-red-500 focus:ring-1 focus:ring-red-500" : "border-theme-border focus:border-theme-primary focus:ring-1 focus:ring-theme-primary"}`} />
                {isEditEmailInvalid && <p className="mt-2 text-xs text-red-500 font-medium">Use an email ending in .ac.uk.</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-theme-muted uppercase tracking-wider mb-2">University</label>
                <div className="relative">
                  <select value={editUniversity} onChange={(e) => setEditUniversity(e.target.value)} className="w-full appearance-none bg-black/40 border border-theme-border rounded-xl px-4 py-3.5 pr-11 text-sm text-theme-text shadow-inner focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all hover:border-theme-primary/50">
                    <option value="" disabled className="bg-theme-panel text-theme-muted">Select your university</option>
                    {universities.map((uni) => (
                      <option key={uni.id || uni.name} value={uni.name} className="bg-theme-panel text-theme-text">{uni.name}</option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4 text-theme-muted">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => setIsEditProfileOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
              <button onClick={handleUpdateProfileRequest} disabled={isUpdatingAccount || !hasProfileChanges} className={`px-4 py-2 text-sm font-bold rounded-xl shadow-lg transition-all active:scale-95 ${hasProfileChanges && !isUpdatingAccount ? "bg-theme-primary hover:opacity-90 text-[var(--btn-text)] shadow-xp-glow" : "glass-panel opacity-70 shadow-none cursor-not-allowed text-theme-muted"}`}>
                {isUpdatingAccount ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Danger Modal */}
      {isDeleteAccountOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity" onClick={() => setIsDeleteAccountOpen(false)}>
          <div className="glass-panel !border-red-500/30 p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500"></div>
            <h3 className="text-2xl font-bold text-theme-text mb-2">Delete Account</h3>
            <p className="text-sm text-theme-muted mb-6 leading-relaxed">
              Are you absolutely sure? This action cannot be undone. This will permanently delete your account, wipe your calendar integrations, and erase all AI conversation history.
            </p>
            <div className="flex justify-end gap-3 mt-8">
              <button onClick={() => setIsDeleteAccountOpen(false)} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
              <button onClick={handleDeleteAccountRequest} className="px-5 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-bold rounded-xl shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-all active:scale-95">Yes, delete everything</button>
            </div>
          </div>
        </div>
      )}

      {/* Action OTP Verification Modal */}
      {isOtpModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity" onClick={() => { setIsOtpModalOpen(false); setVerificationCode(""); }}>
          <div className="glass-panel p-8 max-w-sm w-full relative animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-theme-text mb-2">Security Check</h3>
            <p className="text-sm text-theme-muted mb-6">{otpPurpose === "edit" ? "Enter the 6-digit code sent to verify these profile changes." : "Enter the 6-digit code sent to your email to confirm deletion."}</p>
            {otpError && <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm text-center">{otpError}</div>}
            <form onSubmit={handleVerifyAction}>
              <input type="text" required maxLength={6} value={verificationCode} onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))} className="w-full bg-black/40 border border-theme-border rounded-xl px-4 py-4 mb-6 text-2xl tracking-[0.5em] text-center text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all font-mono placeholder-gray-700 shadow-inner" placeholder="000000" />
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => { setIsOtpModalOpen(false); setVerificationCode(""); }} className="px-4 py-2 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
                <button type="submit" disabled={verificationCode.length !== 6} className="px-4 py-2 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 active:scale-95">Verify & Confirm</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Arena Setup Modal */}
      {showArenaSetup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4" onClick={() => setShowArenaSetup(false)}>
          <div className="glass-panel p-8 w-full max-w-md animate-fade-in-up" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-theme-text tracking-wide">Configure Challenge</h2>
              <button onClick={() => setShowArenaSetup(false)} className="text-theme-muted hover:text-theme-text transition-colors text-xl">✕</button>
            </div>
            <div className="space-y-4">
              
              {/* Dynamic Module Dropdown / Input */}
              <div>
                <label className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Module / Subject</label>
                {availableModules.length > 0 && !arenaConfig.isCustomModule ? (
                  <select 
                    value={arenaConfig.module} 
                    onChange={(e) => {
                      if (e.target.value === "custom") {
                        setArenaConfig({ ...arenaConfig, module: "", isCustomModule: true });
                      } else {
                        setArenaConfig({ ...arenaConfig, module: e.target.value });
                      }
                    }}
                    className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner appearance-none cursor-pointer"
                  >
                    <option value="" disabled className="bg-theme-main text-theme-muted">Select an active module</option>
                    {availableModules.map(m => (
                      <option key={m} value={m} className="bg-theme-main text-theme-text">{m}</option>
                    ))}
                    <option value="custom" className="bg-theme-main text-theme-primary font-bold">Create Custom Module...</option>
                  </select>
                ) : (
                  <div className="relative">
                    <input type="text" placeholder="Enter the broad module name..." className="w-full bg-black/20 border border-theme-border rounded-xl p-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner placeholder-gray-500" value={arenaConfig.module} onChange={(e) => setArenaConfig({ ...arenaConfig, module: e.target.value })} />
                    {availableModules.length > 0 && (
                      <button onClick={() => setArenaConfig({ ...arenaConfig, module: "", isCustomModule: false })} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-theme-muted hover:text-theme-primary">
                        Back to List
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Specific Topics</label>
                <input type="text" placeholder="List key concepts to focus the AI..." className="w-full bg-black/20 border border-theme-border rounded-xl p-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner placeholder-gray-500" value={arenaConfig.topics} onChange={(e) => setArenaConfig({ ...arenaConfig, topics: e.target.value })} />
              </div>

              <div>
                <label className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Difficulty</label>
                <div className="flex gap-2">
                  {["easy", "medium", "hard"].map((diff) => (
                    <button key={diff} onClick={() => setArenaConfig({ ...arenaConfig, diff })} className={`flex-1 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider border transition-colors active:scale-95 ${arenaConfig.diff === diff ? 'bg-theme-primary/20 border-theme-primary text-theme-primary' : 'bg-black/20 border-theme-border text-theme-muted hover:border-theme-primary/50'}`}>
                      {diff}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button onClick={() => router.push(`/challenge?module=${encodeURIComponent(arenaConfig.module)}&topics=${encodeURIComponent(arenaConfig.topics)}&diff=${arenaConfig.diff}`)} className="w-full mt-8 py-3.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl transition-all shadow-xp-glow active:scale-95" disabled={!arenaConfig.module || !arenaConfig.topics}>
              Initialize Engine
            </button>
          </div>
        </div>
      )}

      {/* Rank Progression Modal */}
      {showRankModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4" onClick={() => setShowRankModal(false)}>
          <div className="glass-panel p-8 w-full max-w-sm animate-fade-in-up" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-theme-text tracking-wide">Progression Ladder</h2>
              <button onClick={() => setShowRankModal(false)} className="text-theme-muted hover:text-theme-text transition-colors text-xl">✕</button>
            </div>
            <div className="space-y-3">
              {[
                { title: "Novice", min: 1, max: 4, color: "text-gray-400", border: "border-gray-500/30" },
                { title: "Scholar", min: 5, max: 9, color: "text-green-500", border: "border-green-500/30" },
                { title: "Architect", min: 10, max: 19, color: "text-blue-500", border: "border-blue-500/30" },
                { title: "Grandmaster", min: 20, max: 34, color: "text-purple-500", border: "border-purple-500/30" },
                { title: "Void Walker", min: 35, max: Infinity, color: "text-amber-500", border: "border-amber-500/30" },
              ].map((rank) => {
                const isCurrent = userLevel >= rank.min && userLevel <= rank.max;
                return (
                  <div key={rank.title} className={`flex items-center justify-between p-4 rounded-xl border transition-all duration-300 ${isCurrent ? `bg-theme-primary/10 border-theme-primary/50 shadow-[0_0_20px_rgba(var(--primary-color),0.15)] scale-[1.02]` : 'bg-black/20 border-theme-border opacity-60 grayscale hover:grayscale-0'}`}>
                    <div>
                      <p className={`font-bold ${isCurrent ? 'text-theme-text' : rank.color}`}>{rank.title}</p>
                      <p className="text-[10px] text-theme-muted font-medium tracking-wider uppercase mt-0.5">{rank.max === Infinity ? `Level ${rank.min}+` : `Levels ${rank.min} - ${rank.max}`}</p>
                    </div>
                    {isCurrent && (
                      <div className="px-2 py-1 rounded-md bg-theme-primary/20 border border-theme-primary/50 text-[10px] font-bold text-theme-primary animate-pulse">CURRENT</div>
                    )}
                  </div>
                );
              })}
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