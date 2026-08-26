"use client";

import { useEffect, useState, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Navbar from "../../components/Navbar";
import SettingsModal, { isValidIcsLink } from "../../components/SettingsModal";
import AccessibleDialog from "../../components/AccessibleDialog";
import { showToast } from "../../components/GlobalToast";
import { useFlowSound } from "../../lib/FlowSoundContext";
import { trackEvent } from "../../lib/telemetry";
import { apiFetch, logout } from "../../lib/api";

type CalendarEvent = { title: string; start_time: string; end_time?: string | null; location: string; };
type DashboardAssignment = { id: number; title: string; module: string; deadline: string; };
type DashboardUiSettings = { lms_name?: string; timetable_placeholder?: string; lms_placeholder?: string; };

type DashboardData = {
  user_name?: string; user_email?: string; university_name?: string;
  triage_prompt?: string; active_assignments?: number; completed_assignments?: number;
  canvas_linked?: boolean; timetable_linked?: boolean;
  calendar_events?: CalendarEvent[]; upcoming_deadlines?: DashboardAssignment[];
  ui_settings?: DashboardUiSettings;
  health_stats?: {
    focus_stamina: number;
    weak_topics: string[];
    task_velocity: string;
    current_streak: number;
    active_days_this_week: number;
  };
};

type ChatMutation = {
  type: "UPDATE_TASK";
  task_id: string;
  task_title: string;
  new_status: "todo" | "in-progress" | "completed";
};
type UserProfile = { name: string; email: string; level: number; xp: number; theme: string; ics_url?: string; course?: string; };
type UniversityOption = { id?: string; name: string; };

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
const isUniversityEmail = (email: string) => /@(?:.+\.ac\.uk|bpp\.com)$/i.test(email.trim());

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [user, setUser] = useState<UserProfile | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const cached = localStorage.getItem("flowstudy_user");
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const cached = localStorage.getItem("flowstudy_dashboard");
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  const [isAuthChecking, setIsAuthChecking] = useState(() => {
    if (typeof window === "undefined") return true;
    return !localStorage.getItem("flowstudy_user");
  });
  
  const [loading, setLoading] = useState(() => {
    if (typeof window === "undefined") return true;
    return !localStorage.getItem("flowstudy_dashboard");
  });

  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const lastScrollYRef = useRef(0);

  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<{ role: string, content: string }[]>([
    { role: "ai", content: "Welcome to your command center. How can I help you dominate your schedule today?" }
  ]);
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

  const [arenaConfig, setArenaConfig] = useState({ module: "", topics: "", diff: "medium", isCustomModule: false });
  const [availableModules, setAvailableModules] = useState<string[]>([]);
  const [showTopicSuggestions, setShowTopicSuggestions] = useState(false);

  const { isPlaying: isAudioPlaying, isMuted: isAudioMuted, volume: audioVolume, togglePlayback: toggleAudio, toggleMute: toggleAudioMute, setVolume: setAudioVolume, refreshStream } = useFlowSound();

  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasFetched = useRef(false);
  const lmsName = dashboardData?.ui_settings?.lms_name || "LMS";

  useEffect(() => {
    const savedTheme = localStorage.getItem("flowstudy_theme");
    if (savedTheme) {
      document.documentElement.setAttribute("data-theme", savedTheme);
    }
  }, []);

  useEffect(() => {
    let animationFrame: number | null = null;

    const updateHeader = () => {
      const currentScrollY = window.scrollY;
      const previousScrollY = lastScrollYRef.current;

      if (currentScrollY < 60) {
        setIsHeaderVisible(true);
        lastScrollYRef.current = currentScrollY;
      } else if (Math.abs(currentScrollY - previousScrollY) > 15) {
        setIsHeaderVisible(currentScrollY < previousScrollY);
        lastScrollYRef.current = currentScrollY;
      }

      animationFrame = null;
    };

    const handleWindowScroll = () => {
      if (animationFrame === null) {
        animationFrame = window.requestAnimationFrame(updateHeader);
      }
    };

    window.addEventListener("scroll", handleWindowScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleWindowScroll);
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
    };
  }, []);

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
    if (!loading) return;
    const intervalId = window.setInterval(() => {
      setLoadingMessageIndex((currentIndex) => (currentIndex + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(intervalId);
  }, [loading]);

  useEffect(() => {
    const fetchUniversities = async () => {
      try {
        const response = await apiFetch("/api/v1/users/universities");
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

    const fetchDashboard = async () => {
      try {
        const hasTriage = sessionStorage.getItem("flowstudy_triage_done") === "true";
        const dashResponse = await apiFetch("/api/v1/dashboard/", {
          headers: { "X-Client-Has-Triage": hasTriage ? "true" : "false" }
        });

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
          const historyResponse = await apiFetch("/api/v1/dashboard/chat/history", {
            method: "GET", headers: { "Content-Type": "application/json" }
          });

          if (historyResponse.ok) {
            const historyData = await historyResponse.json();
            const isSystemPrompt = data.triage_prompt && (data.triage_prompt.includes("RECENT CONVERSATION HISTORY") || data.triage_prompt.includes("DashboardData"));

            const syncComplete = data.canvas_linked === true && data.timetable_linked === true;
            const lastTriageDate = localStorage.getItem("flowstudy_last_triage_date");
            const daysSinceTriage = lastTriageDate ? Math.floor((Date.now() - new Date(lastTriageDate).getTime()) / (1000 * 60 * 60 * 24)) : 999;
            const shouldShowTriage = daysSinceTriage >= 3;

            if (!syncComplete) {
              setChatHistory([{ role: "ai", content: `Welcome to your command center. **Please sync your ${lmsName} and Timetable feeds** in the top right so I can begin analyzing your schedule and assignments!` }]);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else if (historyData.length > 0) {
              setChatHistory(historyData);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
            } else if (data.triage_prompt && !hasTriage && !isSystemPrompt && shouldShowTriage) {
              setChatHistory([{ role: "ai", content: data.triage_prompt }]);
              setAiStatus("online");
              sessionStorage.setItem("flowstudy_triage_done", "true");
              localStorage.setItem("flowstudy_last_triage_date", new Date().toISOString());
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
      try {
        const res = await apiFetch("/api/v1/users/me", { method: "GET" });
        if (res.ok) {
          const userData = await res.json();
          setUser(userData);
          localStorage.setItem("flowstudy_user", JSON.stringify(userData)); 
          
          if (userData.theme) {
            localStorage.setItem("flowstudy_theme", userData.theme);
            document.documentElement.setAttribute("data-theme", userData.theme);
          }
          
          setIsAuthChecking(false);
          
          await fetchDashboard();
        } else {
          router.push("/login");
          setIsAuthChecking(false);
        }
      } catch (error) {
        console.error("Error fetching profile:", error);
        setIsAuthChecking(false);
        setLoading(false);
      }
    };

    fetchUserProfile();
  }, [router, lmsName]);

  const topicSuggestions = (() => {
    if (!arenaConfig.module || !dashboardData) return [];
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

    return Array.from(suggestions);
  })();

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

  const handleClearChat = async () => {
    if (!window.confirm("Are you sure you want to clear your conversation history?")) return;

    setChatHistory([{ role: "ai", content: "Conversation cleared. How can I help you dominate your schedule today?" }]);

    try {
      const res = await apiFetch("/api/v1/dashboard/chat/history", {
        method: "DELETE",
      });

      if (!res.ok) {
        let detail = "";
        try {
          const json = await res.json();
          detail = json?.detail || JSON.stringify(json);
        } catch {
          try { detail = await res.text(); } catch { detail = res.statusText; }
        }
        showToast(`Server error: ${res.status} ${detail}`, "error");
        return;
      }
      showToast("Chat history cleared.", "info");
    } catch (err) {
      console.error("Failed to clear chat history:", err);
      showToast("Cleared locally, but server reset failed.", "error");
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isChatLoading) return;
    const userMsg = { role: "user", content: chatInput };
    setChatHistory((prev) => [...prev, userMsg]);
    setChatInput("");
    setIsChatLoading(true);

    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      const response = await apiFetch("/api/v1/dashboard/chat/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
        const statusMap = {
          "todo": "To Do",
          "in-progress": "In Progress",
          "completed": "Completed",
        } as const;

        for (const mutation of data.mutations) {
          const readableStatus = statusMap[mutation.new_status];
          const confirmed = window.confirm(
            `FlowMind proposes moving “${mutation.task_title}” to ${readableStatus}. Apply this change?`,
          );

          trackEvent("ai_agent_mutation_proposed", {
            mutation_type: mutation.type,
            assignment_id: mutation.task_id,
            new_status: mutation.new_status,
            confirmed,
          });
          if (!confirmed) continue;

          const updateResponse = await apiFetch(
            `/api/v1/dashboard/assignments/${mutation.task_id}/status`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: mutation.new_status }),
            },
          );
          if (!updateResponse.ok) {
            showToast("The proposed task change could not be saved.", "error");
            continue;
          }

          showToast(`Moved “${mutation.task_title}” to ${readableStatus}`, "ai");
          trackEvent("ai_agent_mutation_executed", {
            mutation_type: mutation.type,
            assignment_id: mutation.task_id,
            new_status: mutation.new_status,
          });

          const refreshed = await apiFetch("/api/v1/dashboard/", {
            headers: { "X-Client-Has-Triage": "true" },
          });
          if (refreshed.ok) {
            const refreshedData = await refreshed.json() as DashboardData;
            localStorage.setItem("flowstudy_dashboard", JSON.stringify(refreshedData));
            setDashboardData(refreshedData);
          }
        }
      }
    } catch (e) {
      console.error("Chat failed:", e);
      setAiStatus("offline");
      setChatHistory(prev => [...prev, { role: "ai", content: "I'm having trouble connecting to the network right now. Please try again later." }]);
    } finally { setIsChatLoading(false); }
  };

  const handleMarkAsDone = async (assignmentId: number) => {
    try {
      const response = await apiFetch(`/api/v1/dashboard/assignments/${assignmentId}/complete`, {
        method: "PATCH"
      });
      if (response.ok) {
        setDashboardData((prev) => ({
          ...prev,
          upcoming_deadlines: prev?.upcoming_deadlines?.filter((a) => a.id !== assignmentId) ?? [],
          active_assignments: (prev?.active_assignments ?? 0) - 1,
          completed_assignments: (prev?.completed_assignments ?? 0) + 1,
        }));
        showToast("Assignment marked as complete", "success");
        trackEvent("task_completed", {
          assignment_id: assignmentId,
          source: "dashboard_widget"
        });
      }
    } catch {
      showToast("Failed to update assignment status", "error");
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

  const saveNonSensitiveData = async () => {
    if (editUniversity.trim() !== currentProfileUniversity) {
      await apiFetch("/api/v1/users/me/university", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ university_name: editUniversity.trim() })
      });
    }
    if (editCourse.trim() !== (user?.course || "").trim()) {
      await apiFetch("/api/v1/users/settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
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
      showToast("Please fill in all required fields.", "error");
      return;
    }

    if (editEmail.trim() && !isUniversityEmail(editEmail)) {
      setEmptyFields(prev => [...prev, "email"]);
      showToast("Email must end in .ac.uk", "error");
      return;
    }

    if (!hasProfileChanges) { setIsEditProfileOpen(false); return; }

    setIsUpdatingAccount(true);
    setOtpError("");
    setEmptyFields([]);

    const emailOrNameChanged = editName.trim() !== currentProfileName || editEmail.trim() !== currentProfileEmail;
    try {
      if (emailOrNameChanged) {
        const response = await apiFetch("/api/v1/users/me/request-edit", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: editName, email: editEmail })
        });
        if (!response.ok) throw new Error("Failed to request OTP");
        setIsEditProfileOpen(false); setOtpPurpose("edit"); setIsOtpModalOpen(true);
      } else {
        await saveNonSensitiveData();
        setDashboardData(prev => prev ? { ...prev, university_name: editUniversity.trim() } : prev);
        setUser(prev => prev ? { ...prev, course: editCourse.trim() } : prev);
        setIsEditProfileOpen(false);
        showToast("Profile updated successfully", "success");
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to update profile", "error");
    } finally { setIsUpdatingAccount(false); }
  };

  const handleDeleteAccountRequest = async () => {
    setOtpError("");
    try {
      const response = await apiFetch("/api/v1/users/me/request-delete", {
        method: "POST"
      });
      if (!response.ok) throw new Error("Failed to request OTP");
      setIsDeleteAccountOpen(false); setOtpPurpose("delete"); setIsOtpModalOpen(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to start account deletion", "error");
    }
  };

  const handleVerifyAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError("");
    try {
      if (otpPurpose === "edit") {
        const profileResponse = await apiFetch("/api/v1/users/me", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: editName, email: editEmail, code: verificationCode })
        });
        const profileData = await profileResponse.json().catch(() => null);
        if (!profileResponse.ok) {
          const detailText = Array.isArray(profileData?.detail) ? profileData.detail.map((item: { msg: string }) => item.msg).join(" ") : profileData?.detail || "Profile update failed";
          if (String(detailText).toLowerCase().includes("email")) setEmptyFields(["email"]);
          throw new Error(detailText);
        }

        if (profileData?.reauthentication_required === true) {
          setIsOtpModalOpen(false);
          setVerificationCode("");
          setOtpPurpose(null);
          showToast("Email updated. Please sign in again.", "success");
          await logout("/login?accountChanged=true");
          return;
        }

        await saveNonSensitiveData();
        hasFetched.current = false;
        showToast("Profile updated successfully", "success");
        setDashboardData(prev => prev ? { ...prev, university_name: editUniversity.trim(), user_name: editName.trim(), user_email: editEmail.trim() } : prev);
        setUser(prev => prev ? { ...prev, course: editCourse.trim() } : prev);
      }
      else if (otpPurpose === "delete") {
        const response = await apiFetch("/api/v1/users/me", {
          method: "DELETE", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: verificationCode })
        });
        if (!response.ok) throw new Error("Invalid OTP code");
        showToast("Account deleted successfully", "success");
        await logout("/login"); return;
      }
      setIsOtpModalOpen(false); setVerificationCode(""); setOtpPurpose(null);
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "An unexpected error occurred");
      showToast(error instanceof Error ? error.message : "An unexpected error occurred", "error");
    }
  };

  const handleSaveSettings = async () => {
    if (!isValidIcsLink(timetableUrl) || !isValidIcsLink(canvasUrl)) {
      showToast("Please enter valid ICS feed URLs before saving.", "error");
      return;
    }

    setIsSavingSettings(true);
    setSaveSuccess(false);
    try {
      const response = await apiFetch("/api/v1/users/settings/ics-links", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canvas_ics_url: canvasUrl !== "" ? canvasUrl : null, timetable_ics_url: timetableUrl !== "" ? timetableUrl : null })
      });
      if (!response.ok) throw new Error("Failed to save links");
      setSaveSuccess(true);
      showToast("Sync links saved successfully", "success");
      setDashboardData((prev) => ({ ...prev, canvas_linked: canvasUrl !== "" ? true : prev?.canvas_linked, timetable_linked: timetableUrl !== "" ? true : prev?.timetable_linked }));
      apiFetch("/api/v1/dashboard/").then(res => res.json()).then(data => setDashboardData(data));
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save links", "error");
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

  // FIX: Identify if data is completely empty to display educational placeholders
  const stats = dashboardData?.health_stats;
  const isCalibrating = !stats || (stats.focus_stamina === 0 && stats.active_days_this_week === 0 && stats.current_streak === 0);

  if (isAuthChecking || !user || loading) {
    return (
      <div className="min-h-dvh overflow-x-hidden bg-theme-main text-theme-text font-sans flex items-center justify-center relative transition-colors duration-500" role="status" aria-live="polite">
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
    <div className="min-h-dvh overflow-x-hidden bg-theme-main text-theme-text font-sans flex flex-col justify-start relative transition-colors duration-500 pb-20 lg:pb-20">
      <div className="theme-effect-bg"></div>

      <Navbar
        onOpenSettings={() => setIsSettingsOpen(true)}
        syncRequired={dashboardData ? !(dashboardData.canvas_linked && dashboardData.timetable_linked) : false}
      />

      <header className={`w-full max-w-7xl mx-auto px-4 md:px-8 sticky top-4 lg:top-6 z-40 mb-6 transition-transform duration-700 ease-in-out transform-gpu ${isHeaderVisible ? "translate-y-0" : "-translate-y-[150%] pointer-events-none"}`}>
        <div className="w-full bg-theme-main/40 backdrop-blur-2xl backdrop-saturate-150 border border-white/10 rounded-2xl md:rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.15)] px-5 md:px-6 py-4 flex justify-between items-center gap-6">
          <div className="flex items-center gap-4 shrink-0">
            <div>
              <h1 className="text-2xl font-extrabold text-theme-text tracking-tight">Welcome back, {firstName}</h1>
              <p className="text-xs text-theme-primary font-medium tracking-wide uppercase">Command Center</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setIsSettingsOpen(true)} className={`hidden sm:flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl glass-panel shadow-sm transition-all hover:brightness-110 active:scale-95 ${isSynced ? 'text-green-500 !border-green-500/30' : 'text-amber-500 !border-amber-500/30'}`}>
              <span className="relative flex h-2 w-2">
                {!isSynced && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>}
                <span className={`relative inline-flex rounded-full h-2 w-2 ${isSynced ? 'bg-green-500' : 'bg-amber-500'}`}></span>
              </span>
              {isSynced ? 'Feeds Synced' : 'Sync Required'}
            </button>
            <button type="button" onClick={() => setShowArenaSetup(true)} className="px-4 py-2 bg-theme-primary text-[var(--btn-text)] text-sm font-bold rounded-theme shadow-xp-glow hover:opacity-90 active:scale-95 transition-all">
              Enter Arena
            </button>
          </div>

          <div className="flex-1 max-w-md flex flex-col justify-center hidden sm:flex">
            <div className="flex justify-between items-end mb-1">
              <div className="flex items-center gap-2">
                <div className="flex items-center justify-center w-6 h-6 rounded-theme bg-theme-primary/20 border border-theme-primary/50">
                  <span className="text-xs font-bold text-theme-primary">{userLevel}</span>
                </div>
                <button type="button" onClick={() => setShowRankModal(true)} className="text-xs font-bold text-theme-muted hover:text-theme-text hover:underline decoration-theme-primary underline-offset-4 transition-all">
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

      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-3 gap-8 lg:h-[calc(100vh-8rem)] lg:min-h-[850px] z-10 px-4 md:px-8">
        <div className="lg:col-span-2 flex flex-col glass-panel overflow-hidden relative h-[calc(100svh-6rem)] min-h-[600px] lg:h-auto lg:min-h-0">
          <div className="absolute top-0 left-0 right-0 h-1 bg-xp-gradient"></div>
          <div className="px-6 py-4 border-b border-theme-border bg-black/10 backdrop-blur-md z-10 flex justify-between items-center shrink-0">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-theme-text">FlowMind</h2>
              <button
                type="button"
                onClick={handleClearChat}
                aria-label="Clear chat history"
                className="p-1.5 glass-panel hover:bg-red-500/20 text-theme-muted hover:text-red-500 hover:border-red-500/50 transition-all !rounded-lg active:scale-95"
                title="Clear Chat History"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <span className={`flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors duration-500 ${aiStatus === 'online' ? 'text-green-500 bg-green-500/10 border-green-500/20 shadow-[0_0_10px_rgba(34,197,94,0.2)]' : aiStatus === 'overloaded' ? 'text-amber-500 bg-amber-500/10 border-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.2)]' : 'text-red-500 bg-red-500/10 border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.2)]'}`}>
                <span className={`w-2 h-2 rounded-full ${aiStatus === 'online' ? 'bg-green-500 animate-pulse' : aiStatus === 'overloaded' ? 'bg-amber-500 animate-pulse' : 'bg-red-500'}`}></span>
                {aiStatus === 'online' ? 'AI Online' : aiStatus === 'overloaded' ? 'AI Overloaded' : 'AI Offline'}
              </span>

              <div className="flex items-center gap-2">
                <div ref={dropdownRef} className="relative">
                  <button type="button" onClick={(e) => { e.stopPropagation(); setIsAccountMenuOpen(!isAccountMenuOpen); }} aria-label={isAccountMenuOpen ? "Close account menu" : "Open account menu"} aria-expanded={isAccountMenuOpen} aria-controls="account-menu" className="p-2 glass-panel hover:brightness-110 transition-all text-theme-muted hover:text-theme-text active:scale-95 !rounded-full">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                  </button>
                  {isAccountMenuOpen && (
                    <div id="account-menu" className="absolute right-0 mt-3 w-72 glass-panel z-50 overflow-hidden flex flex-col animate-fade-in-up">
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
                        <button type="button" onClick={openProfileEditor} className="w-full text-left px-4 py-2.5 text-sm font-semibold text-theme-muted hover:text-theme-text hover:bg-black/20 rounded-xl transition-colors">Edit Profile</button>
                        <div className="h-px bg-theme-border my-1 mx-2"></div>
                        <button type="button" onClick={() => { setIsDeleteAccountOpen(true); setIsAccountMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm font-bold text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors">Delete Account</button>
                      </div>
                    </div>
                  )}
                </div>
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
                aria-label="Message FlowMind"
                rows={1}
                value={chatInput}
                disabled={isChatLoading || aiStatus === "overloaded" || !isSynced}
                onChange={handleInput}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                placeholder={!isSynced ? "Please sync your feeds to activate the AI..." : aiStatus === "overloaded" ? "AI is cooling down. Please wait..." : "Ask about your assignments, schedule, or study plans..."}
                className="w-full bg-black/40 border border-theme-border rounded-2xl pl-5 pr-14 py-4 text-theme-text placeholder-gray-500 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner resize-none max-h-32 overflow-y-auto custom-scrollbar disabled:opacity-50"
              />
              <button
                type="button"
                onClick={handleSendMessage}
                aria-label="Send message to FlowMind"
                disabled={isChatLoading || !chatInput.trim() || aiStatus === "overloaded" || !isSynced}
                className="absolute right-3 top-1/2 -translate-y-1/2 bg-theme-primary text-[var(--btn-text)] p-2.5 rounded-xl shadow-xp-glow transition-all hover:opacity-90 disabled:opacity-50 disabled:grayscale active:scale-95"
              >
                <svg className="w-5 h-5 ml-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </div>
          </div>
        </div>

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

          <div className="glass-panel p-5 shrink-0 relative overflow-hidden group animate-fade-in-up">
            <div className="absolute top-0 left-0 w-1 h-full bg-theme-primary opacity-75"></div>
            <div className="flex justify-between items-center mb-4 pl-2">
              <h3 className="text-sm font-bold text-theme-text flex items-center gap-2">
                <svg className="w-4 h-4 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                Academic Health
              </h3>
              {isCalibrating && (
                <span className="text-[9px] font-bold text-theme-primary bg-theme-primary/10 border border-theme-primary/20 px-2 py-0.5 rounded-full uppercase tracking-widest animate-pulse">
                  Calibrating
                </span>
              )}
            </div>

            <div className="space-y-4 pl-2">
              <div>
                <div className="flex justify-between items-end mb-1">
                  <span className="text-xs font-semibold text-theme-muted uppercase tracking-wider">Focus Stamina</span>
                  {isCalibrating ? (
                    <span className="text-[10px] font-bold text-theme-muted">Complete sessions to measure</span>
                  ) : (
                    <span className="text-xs font-bold text-theme-text">{stats?.focus_stamina || 0}%</span>
                  )}
                </div>
                <div className="h-1.5 w-full bg-black/40 rounded-full overflow-hidden shadow-inner border border-theme-border/50">
                  <div className="h-full bg-theme-primary shadow-xp-glow rounded-full transition-all duration-1000" style={{ width: `${stats?.focus_stamina || 0}%` }}></div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-xs font-semibold text-theme-muted uppercase tracking-wider block mb-1">Task Velocity</span>
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md border inline-block shadow-sm ${isCalibrating || stats?.task_velocity === "Analyzing..." ? "text-theme-muted bg-black/20 border-theme-border/50" : "text-theme-text bg-black/20 border-theme-border"}`}>
                    {stats && stats.task_velocity !== "Analyzing..." ? stats.task_velocity : "Complete tasks to track pace"}
                  </span>
                </div>

                <div>
                  <span className="text-xs font-semibold text-theme-muted uppercase tracking-wider block mb-1">Consistency</span>
                  <div className="flex flex-col gap-1.5 items-start">
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md border inline-block shadow-sm ${isCalibrating ? "text-theme-muted bg-black/20 border-theme-border/50" : "text-theme-text bg-black/20 border-theme-border"}`}>
                      {stats?.active_days_this_week || 0}/7 Days Active
                    </span>
                    {(stats?.current_streak ?? 0) > 1 ? (
                      <span className="text-[11px] font-bold text-theme-primary bg-theme-primary/10 px-2.5 py-1 rounded-md border border-theme-primary/30 shadow-sm flex items-center gap-1.5 animate-fade-in-up">
                        <svg className="w-3.5 h-3.5 text-theme-primary shrink-0 drop-shadow-md" fill="currentColor" viewBox="0 0 24 24">
                          <path fillRule="evenodd" d="M12.963 2.286a.75.75 0 00-1.071-.136 9.742 9.742 0 00-3.539 6.177A7.547 7.547 0 016.648 6.61a.75.75 0 00-1.152.082A9 9 0 1015.68 4.534a7.46 7.46 0 01-2.717-2.248zM15.75 14.25a3.75 3.75 0 11-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 011.925-3.545 3.75 3.75 0 013.255 3.717z" clipRule="evenodd" />
                        </svg>
                        {stats?.current_streak} Day Streak
                      </span>
                    ) : isCalibrating ? (
                       <span className="text-[10px] font-medium text-theme-muted flex items-center gap-1 mt-0.5">
                         Log in daily to build streak
                       </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-theme-muted uppercase tracking-wider block mb-1.5">Top Vulnerabilities</span>
                <div className="flex flex-wrap gap-1.5">
                  {stats?.weak_topics && stats.weak_topics.length > 0 ? (
                    stats.weak_topics.map((topic, i) => (
                      <span key={i} className="text-[10px] font-bold text-theme-accent bg-theme-accent/10 border border-theme-accent/30 px-2 py-0.5 rounded-md shadow-sm truncate max-w-[140px]">
                        {topic}
                      </span>
                    ))
                  ) : (
                    <span className="text-[10px] font-semibold text-theme-muted bg-black/20 border border-theme-border/50 px-2.5 py-1 rounded-md">
                      Complete Arena quizzes to analyze topics
                    </span>
                  )}
                </div>
              </div>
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
                        <button type="button" onClick={() => handleMarkAsDone(assignment.id)} aria-label={`Mark ${assignment.title} as done`} className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all duration-300 glass-panel hover:brightness-110 text-theme-muted hover:text-green-500 !border-theme-border hover:!border-green-500/40 p-2.5 !rounded-xl shadow-lg z-10 active:scale-95" title="Mark as done">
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
                type="button"
                onClick={() => {
                  trackEvent("flowsound_toggled", { is_playing: !isAudioPlaying });
                  toggleAudio();
                }}
                aria-label={isAudioPlaying ? "Pause FlowSound" : "Play FlowSound"}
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

      {isEditProfileOpen && (
        <AccessibleDialog
          labelledBy="edit-profile-title"
          onClose={() => setIsEditProfileOpen(false)}
          overlayClassName={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-all duration-300 ${emptyFields.length > 0 ? 'bg-red-950/20' : ''}`}
          className="glass-panel p-8 max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto custom-scrollbar relative animate-fade-in-up"
        >
            <h2 id="edit-profile-title" className="text-xl font-bold text-theme-text mb-6">Edit Profile</h2>
            <div className="space-y-4 mb-8">
              <div>
                <label htmlFor="profile-name" className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${emptyFields.includes("name") ? "text-red-500" : "text-theme-muted"}`}>Full Name</label>
                <input id="profile-name" name="name" type="text" autoComplete="name" required value={editName} maxLength={100} aria-invalid={emptyFields.includes("name")} onChange={(e) => { setEditName(e.target.value); if (emptyFields.includes("name")) setEmptyFields(prev => prev.filter(f => f !== "name")); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${emptyFields.includes("name") ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary"}`} />
              </div>
              <div>
                <label htmlFor="profile-email" className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${isEmailErrorState ? "text-red-500" : "text-theme-muted"}`}>Email Address</label>
                <input id="profile-email" name="email" type="email" autoComplete="email" required value={editEmail} maxLength={254} aria-invalid={isEmailErrorState} aria-describedby={isEmailErrorState ? "profile-email-error" : undefined} onChange={(e) => { setEditEmail(e.target.value); if (emptyFields.includes("email")) setEmptyFields(prev => prev.filter(f => f !== "email")); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${isEmailErrorState ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary"}`} />
                {isEmailErrorState && <p id="profile-email-error" role="alert" className="mt-2 text-xs text-red-500 font-medium">Use a supported university email address.</p>}
              </div>
              <div>
                <label htmlFor="profile-university" className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${emptyFields.includes("university") ? "text-red-500" : "text-theme-muted"}`}>University</label>
                <div className="relative">
                  <select id="profile-university" name="university" value={editUniversity} aria-invalid={emptyFields.includes("university")} onChange={(e) => { setEditUniversity(e.target.value); if (emptyFields.includes("university")) setEmptyFields(prev => prev.filter(f => f !== "university")); }} className={`w-full appearance-none bg-black/40 border rounded-xl px-4 py-3.5 pr-11 text-sm text-theme-text shadow-inner focus:outline-none transition-all cursor-pointer ${emptyFields.includes("university") ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary hover:border-theme-primary/50"}`}>
                    <option value="" disabled className="bg-theme-panel text-theme-muted">Select your university</option>
                    {universities.map((uni) => <option key={uni.id || uni.name} value={uni.name} className="bg-theme-panel text-theme-text">{uni.name}</option>)}
                  </select>
                  <div className={`pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4 ${emptyFields.includes("university") ? "text-red-500" : "text-theme-muted"}`}><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg></div>
                </div>
              </div>
              <div>
                <label htmlFor="profile-course" className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${emptyFields.includes("course") ? "text-red-500" : "text-theme-muted"}`}>Program / Course</label>
                <input id="profile-course" name="course" type="text" autoComplete="organization-title" maxLength={150} value={editCourse} aria-invalid={emptyFields.includes("course")} onChange={(e) => { setEditCourse(e.target.value); if (emptyFields.includes("course")) setEmptyFields(prev => prev.filter(f => f !== "course")); }} className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text focus:outline-none transition-all shadow-inner ${emptyFields.includes("course") ? "!border-red-500 !bg-red-500/5 animate-shake focus:!ring-red-500 focus:!ring-1" : "border-theme-border focus:border-theme-primary"}`} placeholder="e.g. BSc Computer Science" />
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setIsEditProfileOpen(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
              <button type="button" onClick={handleUpdateProfileRequest} disabled={isUpdatingAccount || !hasProfileChanges} className={`px-4 py-2 text-sm font-bold rounded-xl shadow-lg transition-all active:scale-95 ${hasProfileChanges && !isUpdatingAccount ? "bg-theme-primary hover:opacity-90 text-[var(--btn-text)] shadow-xp-glow" : "glass-panel opacity-70 shadow-none cursor-not-allowed text-theme-muted"}`}>{isUpdatingAccount ? "Saving..." : "Save Changes"}</button>
            </div>
        </AccessibleDialog>
      )}

      {isDeleteAccountOpen && (
        <AccessibleDialog
          labelledBy="delete-account-title"
          describedBy="delete-account-description"
          onClose={() => setIsDeleteAccountOpen(false)}
          overlayClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity"
          className="glass-panel !border-red-500/30 p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up"
        >
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500"></div>
            <h2 id="delete-account-title" className="text-2xl font-bold text-theme-text mb-2">Delete Account</h2>
            <p id="delete-account-description" className="text-sm text-theme-muted mb-6 leading-relaxed">Are you absolutely sure? This action cannot be undone. This will permanently delete your account, wipe your calendar integrations, and erase all AI conversation history.</p>
            <div className="flex justify-end gap-3 mt-8">
              <button type="button" onClick={() => setIsDeleteAccountOpen(false)} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
              <button type="button" onClick={handleDeleteAccountRequest} className="px-5 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-bold rounded-xl shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-all active:scale-95">Yes, delete everything</button>
            </div>
        </AccessibleDialog>
      )}

      {isOtpModalOpen && (
        <AccessibleDialog
          labelledBy="security-check-title"
          describedBy="security-check-description"
          onClose={() => { setIsOtpModalOpen(false); setVerificationCode(""); }}
          overlayClassName="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md transition-opacity"
          className="glass-panel p-8 max-w-sm w-full relative animate-fade-in-up"
        >
            <h2 id="security-check-title" className="text-xl font-bold text-theme-text mb-2">Security Check</h2>
            <p id="security-check-description" className="text-sm text-theme-muted mb-6">{otpPurpose === "edit" ? "Enter the 6-digit code sent to verify these profile changes." : "Enter the 6-digit code sent to your email to confirm deletion."}</p>
            {otpError && <div id="account-verification-error" role="alert" className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm text-center">{otpError}</div>}
            <form onSubmit={handleVerifyAction}>
              <label htmlFor="account-verification-code" className="sr-only">Verification code</label>
              <input id="account-verification-code" name="verification-code" type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required maxLength={6} value={verificationCode} aria-invalid={Boolean(otpError)} aria-describedby={otpError ? "account-verification-error" : undefined} onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))} className="w-full bg-black/40 border border-theme-border rounded-xl px-4 py-4 mb-6 text-2xl tracking-[0.5em] text-center text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all font-mono placeholder-gray-700 shadow-inner" placeholder="000000" />
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => { setIsOtpModalOpen(false); setVerificationCode(""); }} className="px-4 py-2 rounded-xl text-sm font-medium text-theme-muted hover:bg-black/20 transition-colors">Cancel</button>
                <button type="submit" disabled={verificationCode.length !== 6} className="px-4 py-2 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 active:scale-95">Verify & Confirm</button>
              </div>
            </form>
        </AccessibleDialog>
      )}

      {showArenaSetup && (
        <AccessibleDialog
          labelledBy="arena-setup-title"
          onClose={() => setShowArenaSetup(false)}
          overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4"
          className="glass-panel p-8 w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto custom-scrollbar animate-fade-in-up"
        >
            <div className="flex justify-between items-center mb-6">
              <h2 id="arena-setup-title" className="text-xl font-bold text-theme-text tracking-wide">Configure Challenge</h2>
              <button type="button" onClick={() => setShowArenaSetup(false)} aria-label="Close challenge setup" className="text-theme-muted hover:text-theme-text transition-colors text-xl">✕</button>
            </div>
            <div className="space-y-4">

              <div>
                <span id="review-mode-label" className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Review Mode</span>
                <div role="group" aria-labelledby="review-mode-label" className="flex gap-2 p-1 glass-panel !bg-black/20 !border-theme-border/50 rounded-xl mb-4">
                  <button
                    type="button"
                    aria-pressed={arenaConfig.topics === "adaptive"}
                    onClick={() => setArenaConfig(prev => ({ ...prev, topics: "adaptive" }))}
                    className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${arenaConfig.topics === "adaptive" ? "bg-theme-primary text-[var(--btn-text)] shadow-sm" : "text-theme-muted hover:text-theme-text"}`}
                  >
                    Adaptive
                  </button>
                  <button
                    type="button"
                    aria-pressed={arenaConfig.topics !== "adaptive"}
                    onClick={() => setArenaConfig(prev => ({ ...prev, topics: prev.topics === "adaptive" ? "" : prev.topics }))}
                    className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${arenaConfig.topics !== "adaptive" ? "bg-theme-primary text-[var(--btn-text)] shadow-sm" : "text-theme-muted hover:text-theme-text"}`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="arena-module" className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Module / Subject</label>
                {availableModules.length > 0 && !arenaConfig.isCustomModule ? (
                  <select id="arena-module" name="module" value={arenaConfig.module} onChange={(e) => { if (e.target.value === "custom") { setArenaConfig({ ...arenaConfig, module: "", isCustomModule: true }); } else { setArenaConfig({ ...arenaConfig, module: e.target.value }); } }} className="w-full bg-black/20 border border-theme-border rounded-xl px-4 py-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner appearance-none cursor-pointer">
                    <option value="" disabled className="bg-theme-main text-theme-muted">Select an active module</option>
                    {availableModules.map(m => <option key={m} value={m} className="bg-theme-main text-theme-text">{m}</option>)}
                    <option value="custom" className="bg-theme-main text-theme-primary font-bold">Create Custom Module...</option>
                  </select>
                ) : (
                  <div className="relative">
                    <input id="arena-module" name="module" type="text" autoComplete="off" maxLength={120} placeholder="Enter the broad module name..." className="w-full bg-black/20 border border-theme-border rounded-xl p-3.5 text-theme-text focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary transition-all shadow-inner placeholder-gray-500" value={arenaConfig.module} onChange={(e) => setArenaConfig({ ...arenaConfig, module: e.target.value })} />
                    {availableModules.length > 0 && <button type="button" onClick={() => setArenaConfig({ ...arenaConfig, module: "", isCustomModule: false })} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-theme-muted hover:text-theme-primary">Back to List</button>}
                  </div>
                )}
              </div>

              {arenaConfig.topics !== "adaptive" && (
                <div className="relative animate-fade-in-up">
                  <label htmlFor="arena-topics" className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Specific Topics</label>
                  <input
                    id="arena-topics"
                    name="topics"
                    type="text"
                    autoComplete="off"
                    maxLength={500}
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
              )}

              <div>
                <span id="arena-difficulty-label" className="block text-xs text-theme-muted uppercase tracking-wider mb-2">Difficulty</span>
                <div role="group" aria-labelledby="arena-difficulty-label" className="flex gap-2">
                  {["easy", "medium", "hard"].map((diff) => <button type="button" aria-pressed={arenaConfig.diff === diff} key={diff} onClick={() => setArenaConfig({ ...arenaConfig, diff })} className={`flex-1 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider border transition-colors active:scale-95 ${arenaConfig.diff === diff ? 'bg-theme-primary/20 border-theme-primary text-theme-primary' : 'bg-black/20 border-theme-border text-theme-muted hover:border-theme-primary/50'}`}>{diff}</button>)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                trackEvent("arena_setup_completed", {
                  module: arenaConfig.module,
                  difficulty: arenaConfig.diff,
                  is_custom_module: arenaConfig.isCustomModule,
                  is_adaptive: arenaConfig.topics === "adaptive"
                });
                router.push(`/challenge?module=${encodeURIComponent(arenaConfig.module)}&topics=${encodeURIComponent(arenaConfig.topics)}&diff=${arenaConfig.diff}`);
              }}
              className="w-full mt-8 py-3.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] font-bold rounded-xl transition-all shadow-xp-glow active:scale-95 flex justify-center items-center gap-2"
              disabled={!arenaConfig.module || (!arenaConfig.topics && arenaConfig.topics !== "adaptive")}
            >
              {arenaConfig.topics === "adaptive" && (
                <svg className="w-5 h-5 opacity-80" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
              )}
              Initialize Engine
            </button>
        </AccessibleDialog>
      )}

      {showRankModal && (
        <AccessibleDialog
          labelledBy="rank-dialog-title"
          onClose={() => setShowRankModal(false)}
          overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4"
          className="glass-panel p-8 w-full max-w-sm animate-fade-in-up"
        >
            <div className="flex justify-between items-center mb-6">
              <h2 id="rank-dialog-title" className="text-xl font-bold text-theme-text tracking-wide">Progression Ladder</h2>
              <button type="button" onClick={() => setShowRankModal(false)} aria-label="Close progression ladder" className="text-theme-muted hover:text-theme-text transition-colors text-xl">✕</button>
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
        </AccessibleDialog>
      )}
    </div>
  );
}

export default function Dashboard() {
  return (
    <Suspense fallback={
      <div className="min-h-dvh overflow-x-hidden bg-theme-main text-theme-text font-sans flex items-center justify-center relative transition-colors duration-500" role="status" aria-live="polite">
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
