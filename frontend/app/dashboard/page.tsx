"use client";

import { useEffect, useState, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Navbar from "../../components/Navbar";
import { useFlowSound } from "../../lib/FlowSoundContext";

// --- Types ---
type CalendarEvent = { title: string; start_time: string; end_time?: string | null; location: string; };
type DashboardAssignment = { id: number; title: string; module: string; deadline: string; };
type DashboardUiSettings = { lms_name?: string; timetable_placeholder?: string; lms_placeholder?: string; };

type DashboardData = {
  user_name?: string; user_email?: string; university_name?: string;
  triage_prompt?: string; active_assignments?: number; completed_assignments?: number;
  canvas_linked?: boolean; timetable_linked?: boolean;
  calendar_events?: CalendarEvent[]; upcoming_deadlines?: DashboardAssignment[];
  ui_settings?: DashboardUiSettings;
};

type ChatMutation = { type: string; new_status?: string; };
type UserProfile = { name: string; email: string; level: number; xp: number; theme: string; ics_url?: string; course?: string; };
type UniversityOption = { id?: string; name: string; };
interface Toast { id: number; message: string; type: 'success' | 'info' | 'ai' | 'error'; }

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

const OTHER_UNIVERSITY = { id: "other", name: "Other / Not Listed" };
const isUniversityEmail = (email: string) => /@.+\.ac\.uk$/i.test(email.trim());

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<{ role: string, content: string }[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<"online" | "overloaded" | "offline">("online");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  
  const [isSettingsOpen, setIsSettingsOpen] = useState(() => searchParams.get("openSettings") === "1");
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [showArenaSetup, setShowArenaSetup] = useState(false);
  const [showRankModal, setShowRankModal] = useState(false);
  
  const [canvasUrl, setCanvasUrl] = useState("");
  const [timetableUrl, setTimetableUrl] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editUniversity, setEditUniversity] = useState("");
  const [editCourse, setEditCourse] = useState("");
  
  const [emptyFields, setEmptyFields] = useState<string[]>([]);
  const [isUpdatingAccount, setIsUpdatingAccount] = useState(false);
  const [universities, setUniversities] = useState<UniversityOption[]>([]);
  
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<"edit" | "delete" | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [otpError, setOtpError] = useState("");

  const [toasts, setToasts] = useState<Toast[]>([]);
  
  // Arena State
  const [arenaConfig, setArenaConfig] = useState({ module: "", topics: "", diff: "medium", isCustomModule: false });
  const [availableModules, setAvailableModules] = useState<string[]>([]);
  const [topicSuggestions, setTopicSuggestions] = useState<string[]>([]);
  const [showTopicSuggestions, setShowTopicSuggestions] = useState(false);

  const { isPlaying: isAudioPlaying, isMuted: isAudioMuted, volume: audioVolume, togglePlayback: toggleAudio, toggleMute: toggleAudioMute, setVolume: setAudioVolume, refreshStream } = useFlowSound();
  const [isFlowSoundMenuOpen, setIsFlowSoundMenuOpen] = useState(false);
  
  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasFetched = useRef(false);

  const addToast = (message: string, type: 'success' | 'info' | 'ai' | 'error' = 'ai') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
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

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    setAudioVolume(newVol);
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
    if (!loading) { setLoadingMessageIndex(0); return; }
    const intervalId = window.setInterval(() => {
      setLoadingMessageIndex((currentIndex) => (currentIndex + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(intervalId);
  }, [loading]);

  useEffect(() => {
    const fetchUniversities = async () => {
      const token = localStorage.getItem("flowstudy_token");
      if (!token) return;
      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/universities`, { headers: { "Authorization": `Bearer ${token}` } });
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

    const cachedData = localStorage.getItem("flowstudy_dashboard");
    if (cachedData) {
      try { setDashboardData(JSON.parse(cachedData)); setLoading(false); } catch(e) {}
    }

    const fetchDashboard = async (token: string) => {
      try {
        const hasTriage = sessionStorage.getItem("flowstudy_triage_done") === "true";
        const dashResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/`, {
          headers: { "Authorization": `Bearer ${token}`, "X-Client-Has-Triage": hasTriage ? "true" : "false" }
        });

        if (dashResponse.status === 401) { router.push("/login"); return; }
        if (!dashResponse.ok) throw new Error(`HTTP error! status: ${dashResponse.status}`);
        const data = await dashResponse.json() as DashboardData;

        if (!data.university_name) { router.push("/onboarding"); return; }

        localStorage.setItem("flowstudy_dashboard", JSON.stringify(data));
        setDashboardData(data);
        setLoading(false);

        const extractedModules = Array.from(new Set([
          ...(data.upcoming_deadlines?.map(d => d.module) || []),
          ...(data.calendar_events?.map(e => e.title.split('-')[0].trim()) || [])
        ])).filter(Boolean);
        setAvailableModules(extractedModules);

        try {
          const historyResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/chat/history`, {
            method: "GET", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` }
          });

          if (historyResponse.ok) {
            const historyData = await historyResponse.json();
            const isSystemPrompt = data.triage_prompt && (data.triage_prompt.includes("RECENT CONVERSATION HISTORY") || data.triage_prompt.includes("DashboardData"));
            
            // Hard gate for synced status
            const syncComplete = data.canvas_linked === true && data.timetable_linked === true;

            if (!syncComplete) {
              setChatHistory([{ role: "ai", content: "Welcome to your command center. **Please sync your LMS and Timetable feeds** in the top right so I can begin analyzing your schedule and assignments!" }]);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else if (historyData.length > 0) {
              setChatHistory(historyData);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else if (data.triage_prompt && !hasTriage && !isSystemPrompt) {
              setChatHistory([{ role: "ai", content: data.triage_prompt }]);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else {
              setChatHistory([{ role: "ai", content: "Welcome to your command center. How can I help you dominate your schedule today?" }]);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            }
          } else if (historyResponse.status === 429 || historyResponse.status === 500) {
            setAiStatus("overloaded");
            setChatHistory([{ role: "ai", content: "My circuits are currently overloaded due to high traffic! Please give me a moment to cool down before chatting." }]);
          }
        } catch (err) {
          console.error("Failed to fetch chat history:", err);
          setAiStatus("offline");
          setChatHistory([{ role: "ai", content: "Welcome to your command center. How can I help you today?" }]);
        }
      } catch (err) {
        console.error("Failed to fetch dashboard:", err);
      } finally { setLoading(false); }
    };

    const fetchUserProfile = async () => {
      const token = localStorage.getItem("flowstudy_token");
      if (!token) { setIsAuthChecking(false); router.push("/login"); return; }
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me`, { method: "GET", headers: { "Authorization": `Bearer ${token}` } });
        if (res.ok) {
          const userData = await res.json();
          setUser(userData);
          await fetchDashboard(token);
        } else {
          router.push("/login");
        }
      } catch (error) {
        console.error("Error fetching profile:", error);
      } finally { setIsAuthChecking(false); }
    };

    fetchUserProfile();
  }, [router]);

  // --- Dynamic Arena Suggestions ---
  useEffect(() => {
    if (!arenaConfig.module || !dashboardData) {
      setTopicSuggestions([]);
      return;
    }
    
    const mod = arenaConfig.module.toLowerCase();
    const suggestions = new Set<string>();

    dashboardData.upcoming_deadlines?.forEach(d => {
      if (d.module.toLowerCase().includes(mod) || mod.includes(d.module.toLowerCase())) {
        const cleanTitle = d.title.replace(/assignment|quiz|test|exam|homework|submission/ig, '').trim();
        if (cleanTitle) suggestions.add(cleanTitle);
      }
    });

    dashboardData.calendar_events?.forEach(e => {
      if (e.title.toLowerCase().includes(mod)) {
        const parts = e.title.split('-');
        const cleanTitle = (parts.length > 1 ? parts.slice(1).join('-') : e.title).replace(/lecture|seminar|lab|tutorial/ig, '').trim();
        if (cleanTitle) suggestions.add(cleanTitle);
      }
    });

    setTopicSuggestions(Array.from(suggestions));
  }, [arenaConfig.module, dashboardData]);

  const currentSearchTerm = arenaConfig.topics.split(',').pop()?.trim().toLowerCase() || "";
  const filteredTopics = topicSuggestions.filter(t => t.toLowerCase().includes(currentSearchTerm) && !arenaConfig.topics.toLowerCase().includes(t.toLowerCase()));

  const handleTopicSelect = (topic: string) => {
    const parts = arenaConfig.topics.split(',');
    parts.pop(); 
    const newTopics = parts.length > 0 && parts[0] !== "" ? `${parts.join(', ').trim()}, ${topic}, ` : `${topic}, `;
    setArenaConfig(prev => ({ ...prev, topics: newTopics }));
    setShowTopicSuggestions(false);
  };

  useEffect(() => {
    if (chatContainerRef.current) chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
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
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/chat/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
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
            const statusMap: Record<string, string> = { 'todo': 'To Do', 'in-progress': 'In Progress', 'completed': 'Completed' };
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
    } finally { setIsChatLoading(false); }
  };

  const handleMarkAsDone = async (assignmentId: number) => {
    const token = localStorage.getItem("flowstudy_token");
    if (!token) return;
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/assignments/${assignmentId}/complete`, {
        method: "PATCH", headers: { "Authorization": `Bearer ${token}` }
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
      addToast("Failed to update assignment status", "error");
    }
  };

  const openProfileEditor = () => {
    setEditName(dashboardData?.user_name || user?.name || "");
    setEditEmail(dashboardData?.user_email || user?.email || "");
    setEditUniversity(dashboardData?.university_name || "");
    setEditCourse(user?.course || "");
    setEmptyFields([]);
    setIsEditProfileOpen(true);
    setIsAccountMenuOpen(false);
  };

  const saveNonSensitiveData = async (token: string) => {
    if (editUniversity.trim() !== currentProfileUniversity) {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me/university`, {
        method: "PATCH", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ university_name: editUniversity.trim() })
      });
    }
    if (editCourse.trim() !== (user?.course || "").trim()) {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/settings`, {
        method: "PUT", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ course: editCourse.trim() })
      });
    }
  };

  const handleUpdateProfileRequest = async () => {
    const currentEmpty = [];
    if (!editName.trim()) currentEmpty.push("name");
    if (!editEmail.trim()) currentEmpty.push("email");
    if (!editUniversity.trim()) currentEmpty.push("university");
    if (!editCourse.trim()) currentEmpty.push("course");

    if (currentEmpty.length > 0) {
      setEmptyFields(currentEmpty);
      addToast("Please fill in all required fields.", "error");
      return;
    }

    if (editEmail.trim() && !isUniversityEmail(editEmail)) {
      setEmptyFields(prev => [...prev, "email"]);
      addToast("Email must end in .ac.uk", "error");
      return;
    }

    if (!hasProfileChanges) { setIsEditProfileOpen(false); return; }

    setIsUpdatingAccount(true);
    setOtpError("");
    setEmptyFields([]);

    const emailOrNameChanged = editName.trim() !== currentProfileName || editEmail.trim() !== currentProfileEmail;
    const token = localStorage.getItem("flowstudy_token") || "";

    try {
      if (emailOrNameChanged) {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me/request-edit`, {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ name: editName, email: editEmail })
        });
        if (!response.ok) throw new Error("Failed to request OTP");
        setIsEditProfileOpen(false); setOtpPurpose("edit"); setIsOtpModalOpen(true);
      } else {
        await saveNonSensitiveData(token);
        setDashboardData(prev => prev ? { ...prev, university_name: editUniversity.trim() } : prev);
        setUser(prev => prev ? { ...prev, course: editCourse.trim() } : prev);
        setIsEditProfileOpen(false);
        addToast("Profile updated successfully", "success");
      }
    } catch (error) {
      addToast(error instanceof Error ? error.message : "Failed to update profile", "error");
    } finally { setIsUpdatingAccount(false); }
  };

  const handleDeleteAccountRequest = async () => {
    setOtpError("");
    try {
      const token = localStorage.getItem("flowstudy_token");
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me/request-delete`, {
        method: "POST", headers: { "Authorization": `Bearer ${token}` }
      });
      if (!response.ok) throw new Error("Failed to request OTP");
      setIsDeleteAccountOpen(false); setOtpPurpose("delete"); setIsOtpModalOpen(true);
    } catch (error) {
      addToast(error instanceof Error ? error.message : "Failed to start account deletion", "error");
    }
  };

  const handleVerifyAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError("");
    const token = localStorage.getItem("flowstudy_token") || "";

    try {
      if (otpPurpose === "edit") {
        const profileResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me`, {
          method: "PATCH", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ name: editName, email: editEmail, code: verificationCode })
        });
        if (!profileResponse.ok) {
          const errorData = await profileResponse.json().catch(() => null);
          const detailText = Array.isArray(errorData?.detail) ? errorData.detail.map((item: any) => item.msg).join(" ") : errorData?.detail || "Profile update failed";
          if (String(detailText).toLowerCase().includes("email")) setEmptyFields(["email"]);
          throw new Error(detailText);
        }

        await saveNonSensitiveData(token);
        hasFetched.current = false;
        addToast("Profile updated successfully", "success");
        setDashboardData(prev => prev ? { ...prev, university_name: editUniversity.trim(), user_name: editName.trim(), user_email: editEmail.trim() } : prev);
        setUser(prev => prev ? { ...prev, course: editCourse.trim() } : prev);
      }
      else if (otpPurpose === "delete") {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me`, {
          method: "DELETE", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ code: verificationCode })
        });
        if (!response.ok) throw new Error("Invalid OTP code");
        addToast("Account deleted successfully", "success");
        localStorage.clear(); router.push("/login"); return;
      }
      setIsOtpModalOpen(false); setVerificationCode(""); setOtpPurpose(null);
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "An unexpected error occurred");
      addToast(error instanceof Error ? error.message : "An unexpected error occurred", "error");
    }
  };

  const handleSaveSettings = async () => {
    setIsSavingSettings(true);
    setSaveSuccess(false);
    try {
      const token = localStorage.getItem("flowstudy_token");
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/settings/ics-links`, {
        method: "PATCH", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ canvas_ics_url: canvasUrl !== "" ? canvasUrl : null, timetable_ics_url: timetableUrl !== "" ? timetableUrl : null })
      });
      if (!response.ok) throw new Error("Failed to save links");
      setSaveSuccess(true);
      addToast("Sync links saved successfully", "success");
      setDashboardData((prev) => ({ ...prev, canvas_linked: canvasUrl !== "" ? true : prev?.canvas_linked, timetable_linked: timetableUrl !== "" ? true : prev?.timetable_linked }));
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard/`, { headers: { "Authorization": `Bearer ${token}` } }).then(res => res.json()).then(data => setDashboardData(data));
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to save links", "error");
    } finally { setIsSavingSettings(false); }
  };

  const displayName = (user?.name || dashboardData?.user_name || "Student").trim();
  const firstName = displayName.split(/\s+/)[0] || "Student";
  const userLevel = user?.level ?? 1;
  const userXp = user?.xp ?? 0;
  const rankTitle = getRankTitle(userLevel);
  const currentProfileName = (dashboardData?.user_name || user?.name || "").trim();
  const currentProfileEmail = (dashboardData?.user_email || user?.email || "").trim();
  const currentProfileUniversity = (dashboardData?.university_name || "").trim();
  const hasProfileChanges = editName.trim() !== currentProfileName || editEmail.trim() !== currentProfileEmail || editUniversity.trim() !== currentProfileUniversity || editCourse.trim() !== (user?.course || "").trim();
  const isEmailErrorState = emptyFields.includes("email") || (editEmail.trim().length > 0 && !isUniversityEmail(editEmail));
  const isSynced = dashboardData?.canvas_linked && dashboardData?.timetable_linked;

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
            <p className="text-theme-muted text-sm font-medium tracking-wide animate-pulse">{LOADING_MESSAGES[loadingMessageIndex]}</p>
          </div>
        </div>
      </div>
    );
  }

  const calendarEvents = dashboardData?.calendar_events ?? [];
  const upcomingDeadlines = dashboardData?.upcoming_deadlines ?? [];

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-theme-main text-theme-text font-sans flex flex-col justify-start relative transition-colors duration-500 pb-12 lg:pb-0" onScroll={handleScroll}>
      <div className="theme-effect-bg"></div>

      {/* Universal Global Navigation */}
      <Navbar />

      {/* GLOBAL DASHBOARD SECONDARY HEADER */}
      <header className={`w-full sticky top-0 z-40 mb-4 transition-all duration-500 ease-out bg-theme-main/90 backdrop-blur-xl border-b border-theme-border shadow-sm ${isHeaderVisible ? "translate-y-0 opacity-100" : "-translate-y-[120%] opacity-0 pointer-events-none"}`}>
        <div className="max-w-7xl mx-auto w-full px-6 py-4 flex justify-between items-center gap-6">
          <div className="flex items-center gap-4 shrink-0">
            <div>
              <h1 className="text-2xl font-extrabold text-theme-text tracking-tight">Welcome back, {firstName}</h1>
              <p className="text-xs text-theme-primary font-medium tracking-wide uppercase">Command Center</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button onClick={() => setIsSettingsOpen(true)} className={`hidden sm:flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl glass-panel shadow-sm transition-all hover:brightness-110 active:scale-95 ${dashboardData?.canvas_linked && dashboardData?.timetable_linked ? 'text-green-500 !border-green-500/30' : 'text-amber-500 !border-amber-500/30'}`}>
              <span className="relative flex h-2 w-2">
                {!(dashboardData?.canvas_linked && dashboardData?.timetable_linked) && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>}
                <span className={`relative inline-flex rounded-full h-2 w-2 ${dashboardData?.canvas_linked && dashboardData?.timetable_linked ? 'bg-green-500' : 'bg-amber-500'}`}></span>
              </span>
              {dashboardData?.canvas_linked && dashboardData?.timetable_linked ? 'Feeds Synced' : 'Sync Required'}
            </button>
            <button onClick={() => setShowArenaSetup(true)} className="px-4 py-2 bg-theme-primary text-[var(--btn-text)] text-sm font-bold rounded-theme shadow-xp-glow hover:opacity-90 active:scale-95 transition-all">
              Enter Arena
            </button>
          </div>

          <div className="flex-1 max-w-md flex flex-col justify-center hidden sm:flex">
            <div className="flex justify-between items-end mb-1">
              <div className="flex items-center gap-2">
                <div className="flex items-center justify-center w-6 h-6 rounded-theme bg-theme-primary/20 border border-theme-primary/50">
                  <span className="text-xs font-bold text-theme-primary">{userLevel}</span>
                </div>
                <button onClick={() => setShowRankModal(true)} className="text-xs font-bold text-theme-muted hover:text-theme-text hover:underline decoration-theme-primary underline-offset-4 transition-all">
                  {rankTitle}
                </button>
              </div>
              <div className="text-right">
                <span className="text-xs font-bold text-theme-primary">{userXp}</span>
                <span className="text-[10px] text-theme-muted font-medium ml-1">/ {userLevel * 100} XP</span>
              </div>
            </div>
            <div className="h-3 w-full bg-black/40 shadow-inner rounded-full border border-theme-border">
              <div className="h-full transition-all duration-1000 ease-out bg-xp-gradient shadow-xp-glow rounded-full" style={{ width: `${Math.min(100, (userXp / (userLevel * 100)) * 100)}%` }}></div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-8 lg:h-[calc(100vh-8rem)] lg:min-h-[850px] z-10 px-4 md:px-8">
        
        {/* LEFT COLUMN: THE GLASS CHAT UI */}
        <div className="lg:col-span-2 flex flex-col glass-panel overflow-hidden relative h-[calc(100svh-6rem)] min-h-[600px] lg:h-auto lg:min-h-0">
          <div className="absolute top-0 left-0 right-0 h-1 bg-xp-gradient"></div>
          <div className="px-6 py-4 border-b border-theme-border bg-black/10 backdrop-blur-md z-10 flex justify-between items-center shrink-0">
            <h2 className="text-xl font-bold text-theme-text">FlowStudy Assistant</h2>
            <div className="flex items-center gap-3">
              <span className={`flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors duration-500 ${aiStatus === 'online' ? 'text-green-500 bg-green-500/10 border-green-500/20 shadow-[0_0_10px_rgba(34,197,94,0.2)]' : aiStatus === 'overloaded' ? 'text-amber-500 bg-amber-500/10 border-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.2)]' : 'text-red-500 bg-red-500/10 border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.2)]'}`}>
                <span className={`w-2 h-2 rounded-full ${aiStatus === 'online' ? 'bg-green-500 animate-pulse' : aiStatus === 'overloaded' ? 'bg-amber-500 animate-pulse' : 'bg-red-500'}`}></span>
                {aiStatus === 'online' ? 'AI Online' : aiStatus === 'overloaded' ? 'AI Overloaded' : 'AI Offline'}
              </span>

              {/* Account Menu */}
              <div ref={dropdownRef} className="relative">
                <button onClick={(e) => { e.stopPropagation(); setIsAccountMenuOpen(!isAccountMenuOpen); }} className="p-2 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text active:scale-95 !rounded-full">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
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
                          <span className="text-xs font-semibold text-theme-text bg-black/20 border border-theme-border px-2.5 py-1 rounded-md truncate max-w-[130px]" title={dashboardData?.university_name}>{dashboardData?.university_name || "None"}</span>
                        </div>
                        <div className="flex justify-between items-center mt-3">
                          <span className="text-sm text-theme-text">Program</span>
                          <span className="text-xs font-semibold text-theme-text bg-black/20 border border-theme-border px-2.5 py-1 rounded-md truncate max-w-[130px]" title={user?.course || "Not set"}>{user?.course || "Not set"}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-theme-text">{dashboardData?.ui_settings?.lms_name || "LMS"} Sync</span>
                          {dashboardData?.canvas_linked ? <span className="flex items-center gap-1.5 text-xs font-bold text-green-500 uppercase tracking-wide"><span className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]"></span> Active</span> : <span className="flex items-center gap-1.5 text-xs font-bold text-red-500 uppercase tracking-wide"><span className="w-1.5 h-1.5 rounded-full bg-red-500"></span> Missing</span>}
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-theme-text">Timetable Sync</span>
                          {dashboardData?.timetable_linked ? <span className="flex items-center gap-1.5 text-xs font-bold text-green-500 uppercase tracking-wide"><span className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]"></span> Active</span> : <span className="flex items-center gap-1.5 text-xs font-bold text-red-500 uppercase tracking-wide"><span className="w-1.5 h-1.5 rounded-full bg-red-500"></span> Missing</span>}
                        </div>
                      </div>
                    </div>
                    <div className="p-2 flex flex-col gap-1">
                      <button onClick={openProfileEditor} className="w-full text-left px-4 py-2.5 text-sm font-semibold text-theme-muted hover:text-theme-text hover:bg-black/20 rounded-xl transition-colors">Edit Profile</button>
                      <div className="h-px bg-theme-border my-1 mx-2"></div>
                      <button onClick={() => { setIsDeleteAccountOpen(true); setIsAccountMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm font-bold text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors">Delete Account</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div ref={chatContainerRef} className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
            {chatHistory.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] md:max-w-[75%] p-4 shadow-lg prose prose-sm ${msg.role === "user" ? "bg-theme-primary text-[var(--btn-text)] rounded-2xl rounded-tr-sm backdrop-blur-md shadow-xp-glow prose-invert prose-p:leading-relaxed" : "glass-panel !rounded-2xl !rounded-tl-sm prose-invert prose-p:leading-relaxed prose-a:text-theme-primary prose-strong:text-theme-primary"}`}>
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

          <div className="p-4 bg-black/20 backdrop-blur-lg border-t border-theme-border shrink-0">
            <div className="relative flex items-center max-w-4xl mx-auto">
              <textarea 
                ref={textareaRef} 
                rows={1} 
                value={chatInput} 
                disabled={isChatLoading || aiStatus === "overloaded" || !isSynced} 
                onChange={handleInput} 
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }} 
                placeholder={!isSynced ? "Please sync your feeds to activate the AI..." : aiStatus === "overloaded" ? "AI is cooling down. Please wait..." : "Ask about your assignments, schedule, or study plans..."} 
                className="w-full bg-black/40 border border-theme-border rounded-2xl pl-5 pr-14 py-4 text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner resize-none max-h-32 overflow-y-auto custom-scrollbar disabled:opacity-50" 
              />
              <button 
                onClick={handleSendMessage} 
                disabled={isChatLoading || !chatInput.trim() || aiStatus === "overloaded" || !isSynced} 
                className="absolute right-3 top-1/2 -translate-y-1/2 bg-theme-primary text-[var(--btn-text)] p-2.5 rounded-xl shadow-xp-glow transition-all hover:opacity-90 disabled:opacity-50 disabled:grayscale active:scale-95"
              >
                <svg className="w-5 h-5 ml-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: STATS, CLASSES, DEADLINES */}
        <div className="flex flex-col gap-6 lg:h-full">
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

          <div className="glass-panel p-5 flex flex-col h-[350px] lg:h-auto lg:flex-1 min-h-0 overflow-hidden">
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
                    const timeString = endDate ? `${startDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : startDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

                    return (
                      <li key={idx} className="p-4 bg-black/20 hover:bg-black/40 transition-all duration-300 rounded-2xl border border-theme-border shadow-sm group relative overflow-hidden">
                        <div className="absolute left-0 top-0 bottom-0 w-1 bg-xp-gradient opacity-75"></div>
                        <h4 className="font-semibold text-theme-text text-sm leading-snug pl-2">{event.title}</h4>
                        <div className="mt-2 pl-2 flex flex-col gap-1.5 text-xs font-medium text-theme-muted">
                          <span className="flex items-center gap-2"><svg className="w-4 h-4 text-theme-primary/70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>{startDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} • {timeString}</span>
                          <span className="flex items-center gap-2"><svg className="w-4 h-4 text-theme-primary/70" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>{event.location}</span>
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

          <div className="glass-panel p-5 flex flex-col h-[350px] lg:h-auto lg:flex-1 min-h-0 overflow-hidden">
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

          {/* Custom Lo-Fi Audio Player */}
          <div className="glass-panel p-5 shrink-0 flex flex-col justify-between relative overflow-hidden group">
            <div className="absolute top-0 left-0 w-1 h-full bg-theme-primary opacity-75"></div>

            <div className="flex items-center justify-between mb-4 pl-2">
              <div>
                <h3 className="text-sm font-bold text-theme-text flex items-center gap-2">
                  <svg className="w-4 h-4 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" /></svg>
                  FlowSound
                </h3>
                <p className="text-[10px] text-theme-muted uppercase tracking-wider font-semibold mt-0.5">24/7 Lo-Fi Beats</p>
              </div>

              {/* Pulsing visualizer when playing */}
              <div className="flex items-end gap-1 h-4">
                <span className={`w-1 bg-theme-primary rounded-t-sm transition-all duration-300 ${isAudioPlaying ? 'h-full animate-[bounce_1s_infinite]' : 'h-1'}`}></span>
                <span className={`w-1 bg-theme-primary rounded-t-sm transition-all duration-300 ${isAudioPlaying ? 'h-2/3 animate-[bounce_1s_infinite_0.2s]' : 'h-1'}`}></span>
                <span className={`w-1 bg-theme-primary rounded-t-sm transition-all duration-300 ${isAudioPlaying ? 'h-full animate-[bounce_1s_infinite_0.4s]' : 'h-1'}`}></span>
              </div>
            </div>
            <div className="flex items-center gap-4 pl-2">
              <button type="button" onClick={refreshStream} aria-label="Refresh FlowSound track" title="Resync Live Stream" className="text-theme-muted hover:text-theme-text transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 11a8.1 8.1 0 0 0-14.7-4.7L3 8m0 0V3m0 5h5m-4 5a8.1 8.1 0 0 0 14.7 4.7L21 16m0 0v5m0-5h-5" /></svg>
              </button>
              <button
                onClick={toggleAudio}
                className="w-10 h-10 shrink-0 rounded-full bg-theme-primary text-[var(--btn-text)] flex items-center justify-center shadow-xp-glow hover:opacity-90 active:scale-95 transition-all"
              >
                {isAudioPlaying ? (
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" /></svg>
                ) : (
                  <svg className="w-5 h-5 ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                )}
              </button>

              <div className="flex-1 flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleAudioMute}
                  aria-label={isAudioMuted ? "Unmute FlowSound" : "Mute FlowSound"}
                  title={isAudioMuted ? "Unmute" : "Mute"}
                  className="text-theme-muted hover:text-theme-text transition-colors shrink-0"
                >
                  {isAudioMuted ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5L6 9H3v6h3l5 4V5zm8 5l-4 4m0-4l4 4" /></svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /></svg>
                  )}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.001" 
                  value={audioVolume}
                  onChange={handleVolumeChange}
                  className="w-full h-1.5 bg-black/40 rounded-lg appearance-none cursor-pointer focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--primary-color) ${audioVolume * 100}%, rgba(0,0,0,0.4) ${audioVolume * 100}%)`
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Global Glassmorphism Toast Container */}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 pointer-events-none">
        {toasts.map(toast => (
          <div key={toast.id} className={`flex items-center gap-3 px-4 py-3 rounded-2xl border backdrop-blur-xl shadow-2xl pointer-events-auto animate-[slideIn_0.3s_ease-out] transition-all ${toast.type === 'ai' ? 'bg-theme-panel/90 border-theme-primary/30 text-theme-text' : toast.type === 'success' ? 'bg-green-900/40 border-green-500/30 text-green-100' : toast.type === 'error' ? 'bg-red-900/40 border-red-500/30 text-red-100' : 'bg-blue-900/40 border-blue-500/30 text-blue-100'}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-inner ${toast.type === 'ai' ? 'bg-theme-primary/20 text-theme-primary shadow-theme-primary/20' : toast.type === 'success' ? 'bg-green-500/20 text-green-400 shadow-green-500/20' : toast.type === 'error' ? 'bg-red-500/20 text-red-400 shadow-red-500/20' : 'bg-blue-500/20 text-blue-400 shadow-blue-500/20'}`}>
              {toast.type === 'ai' ? <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg> : toast.type === 'success' ? <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg> : toast.type === 'error' ? <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86l-7.2 12.5A2 2 0 004.81 19h14.38a2 2 0 001.72-2.64l-7.2-12.5a2 2 0 00-3.42 0z" /></svg> : <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
            </div>
            <p className="text-sm font-semibold tracking-wide pr-2">{toast.message}</p>
          </div>
        ))}
      </div>

      {/* Settings Modal */}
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
                {saveSuccess && <div className="text-sm font-semibold text-green-500 flex items-center gap-2 mr-auto bg-green-500/10 px-3 py-1.5 rounded-lg border border-green-500/20"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg> Links Saved</div>}
                <button onClick={() => setIsSettingsOpen(false)} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:text-theme-text hover:bg-black/20 transition-colors">Cancel</button>
                <button onClick={handleSaveSettings} disabled={isSavingSettings} className="px-5 py-2.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 active:scale-95">{isSavingSettings ? "Saving..." : "Save Links"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {isEditProfileOpen && (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-all duration-300 ${emptyFields.length > 0 ? 'bg-red-950/20' : ''}`} onClick={() => setIsEditProfileOpen(false)}>
          <div className="glass-panel p-8 max-w-sm w-full relative animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-bold text-theme-text mb-6">Edit Profile</h3>
            <div className="space-y-4 mb-8">
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${emptyFields.includes("name") ? "text-red-500" : "text-theme-muted"}`}>Full Name</label>
                <input type="text" value={editName} onChange={(e) => { setEditName(e.target.value); if (emptyFields.includes("name")) setEmptyFields(prev => prev.filter(f => f !== "name")); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${emptyFields.includes("name") ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary"}`} />
              </div>
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${isEmailErrorState ? "text-red-500" : "text-theme-muted"}`}>Email Address</label>
                <input type="email" value={editEmail} onChange={(e) => { setEditEmail(e.target.value); if (emptyFields.includes("email")) setEmptyFields(prev => prev.filter(f => f !== "email")); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${isEmailErrorState ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary focus:ring-1 focus:ring-theme-primary"}`} />
                {isEmailErrorState && <p className="mt-2 text-xs text-red-500 font-medium">Use an email ending in .ac.uk.</p>}
              </div>
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${emptyFields.includes("university") ? "text-red-500" : "text-theme-muted"}`}>University</label>
                <div className="relative">
                  <select value={editUniversity} onChange={(e) => { setEditUniversity(e.target.value); if (emptyFields.includes("university")) setEmptyFields(prev => prev.filter(f => f !== "university")); }} className={`w-full appearance-none bg-black/40 border rounded-xl px-4 py-3.5 pr-11 text-sm text-theme-text shadow-inner focus:outline-none transition-all cursor-pointer ${emptyFields.includes("university") ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary hover:border-theme-primary/50"}`}>
                    <option value="" disabled className="bg-theme-panel text-theme-muted">Select your university</option>
                    {universities.map((uni) => <option key={uni.id || uni.name} value={uni.name} className="bg-theme-panel text-theme-text">{uni.name}</option>)}
                  </select>
                  <div className={`pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4 ${emptyFields.includes("university") ? "text-red-500" : "text-theme-muted"}`}><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg></div>
                </div>
              </div>
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${emptyFields.includes("course") ? "text-red-500" : "text-theme-muted"}`}>Program / Course</label>
                <input type="text" value={editCourse} onChange={(e) => { setEditCourse(e.target.value); if (emptyFields.includes("course")) setEmptyFields(prev => prev.filter(f => f !== "course")); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${emptyFields.includes("course") ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary"}`} placeholder="e.g. BSc Computer Science" />
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => setIsEditProfileOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
              <button onClick={handleUpdateProfileRequest} disabled={isUpdatingAccount || !hasProfileChanges} className={`px-4 py-2 text-sm font-bold rounded-xl shadow-lg transition-all active:scale-95 ${hasProfileChanges && !isUpdatingAccount ? "bg-theme-primary hover:opacity-90 text-[var(--btn-text)] shadow-xp-glow" : "glass-panel opacity-70 shadow-none cursor-not-allowed text-theme-muted"}`}>{isUpdatingAccount ? "Saving..." : "Save Changes"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Modal */}
      {isDeleteAccountOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity" onClick={() => setIsDeleteAccountOpen(false)}>
          <div className="glass-panel !border-red-500/30 p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500"></div>
            <h3 className="text-2xl font-bold text-theme-text mb-2">Delete Account</h3>
            <p className="text-sm text-theme-muted mb-6 leading-relaxed">Are you absolutely sure? This action cannot be undone. This will permanently delete your account, wipe your calendar integrations, and erase all AI conversation history.</p>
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
          <div className="glass-panel p-8 w-full max-w-md animate-fade-in-up overflow-visible" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-theme-text tracking-wide">Configure Challenge</h2>
              <button onClick={() => setShowArenaSetup(false)} className="text-theme-muted hover:text-theme-text transition-colors text-xl">✕</button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Module / Subject</label>
                {availableModules.length > 0 && !arenaConfig.isCustomModule ? (
                  <select value={arenaConfig.module} onChange={(e) => { if (e.target.value === "custom") { setArenaConfig({ ...arenaConfig, module: "", isCustomModule: true }); } else { setArenaConfig({ ...arenaConfig, module: e.target.value }); } }} className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner appearance-none cursor-pointer">
                    <option value="" disabled className="bg-theme-main text-theme-muted">Select an active module</option>
                    {availableModules.map(m => <option key={m} value={m} className="bg-theme-main text-theme-text">{m}</option>)}
                    <option value="custom" className="bg-theme-main text-theme-primary font-bold">Create Custom Module...</option>
                  </select>
                ) : (
                  <div className="relative">
                    <input type="text" placeholder="Enter the broad module name..." className="w-full bg-black/20 border border-theme-border rounded-xl p-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner placeholder-gray-500" value={arenaConfig.module} onChange={(e) => setArenaConfig({ ...arenaConfig, module: e.target.value })} />
                    {availableModules.length > 0 && <button onClick={() => setArenaConfig({ ...arenaConfig, module: "", isCustomModule: false })} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-theme-muted hover:text-theme-primary">Back to List</button>}
                  </div>
                )}
              </div>

              <div className="relative">
                <label className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Specific Topics</label>
                <input
                  type="text"
                  placeholder="List key concepts to focus the AI..."
                  className="w-full bg-black/20 border border-theme-border rounded-xl p-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner placeholder-gray-500"
                  value={arenaConfig.topics}
                  onChange={(e) => {
                    setArenaConfig({ ...arenaConfig, topics: e.target.value });
                    setShowTopicSuggestions(true);
                  }}
                  onFocus={() => setShowTopicSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowTopicSuggestions(false), 200)}
                />

                {/* Topic Auto-Suggestions Dropdown */}
                {showTopicSuggestions && filteredTopics.length > 0 && (
                  <div className="absolute z-50 left-0 right-0 mt-2 max-h-48 overflow-y-auto custom-scrollbar border border-theme-border rounded-xl p-2 bg-theme-panel backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
                    <div className="px-3 py-1.5 text-[10px] font-bold text-theme-primary uppercase tracking-wider">
                      Suggested from {arenaConfig.module || "your schedule"}
                    </div>
                    {filteredTopics.map(topic => (
                      <button
                        type="button"
                        key={topic}
                        onClick={() => handleTopicSelect(topic)}
                        className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-theme-text hover:bg-theme-primary/20 hover:text-theme-primary transition-colors border border-transparent hover:border-theme-primary/30"
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Difficulty</label>
                <div className="flex gap-2">
                  {["easy", "medium", "hard"].map((diff) => <button key={diff} onClick={() => setArenaConfig({ ...arenaConfig, diff })} className={`flex-1 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider border transition-colors active:scale-95 ${arenaConfig.diff === diff ? 'bg-theme-primary/20 border-theme-primary text-theme-primary' : 'bg-black/20 border-theme-border text-theme-muted hover:border-theme-primary/50'}`}>{diff}</button>)}
                </div>
              </div>
            </div>
            <button onClick={() => router.push(`/challenge?module=${encodeURIComponent(arenaConfig.module)}&topics=${encodeURIComponent(arenaConfig.topics)}&diff=${arenaConfig.diff}`)} className="w-full mt-8 py-3.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl transition-all shadow-xp-glow active:scale-95" disabled={!arenaConfig.module || !arenaConfig.topics}>Initialize Engine</button>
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
                    {isCurrent && <div className="px-2 py-1 rounded-md bg-theme-primary/20 border border-theme-primary/50 text-[10px] font-bold text-theme-primary animate-pulse">CURRENT</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  return (
    <Suspense fallback={
      <div className="h-screen overflow-hidden bg-theme-main text-theme-text font-sans flex items-center justify-center relative transition-colors duration-500">
        <div className="theme-effect-bg"></div>
        <div className="flex flex-col items-center justify-center space-y-5 text-center z-10">
          <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-theme-primary/20 blur-2xl animate-pulse"></div>
            <div className="w-14 h-14 rounded-full border-4 border-theme-primary/25 border-t-theme-primary animate-spin shadow-xp-glow"></div>
          </div>
          <div className="space-y-1">
            <p className="text-theme-text font-semibold tracking-wide">Initializing secure connection...</p>
          </div>
        </div>
      </div>
    }>
      <DashboardContent />
    </Suspense>
  );
}
