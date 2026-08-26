"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useFlowSound } from "../../lib/FlowSoundContext";
import { trackEvent } from "../../lib/telemetry";
import { showToast } from "../../components/GlobalToast";
import { apiFetch } from "../../lib/api";

const WORK_TIME = 25 * 60;
const BREAK_TIME = 5 * 60;
const FOCUS_SESSION_KEY = "flowstudy_focus_session_id";

type FocusCompletion = {
  xp_awarded: number;
  level: number;
  xp: number;
  title: string;
};

const startSecureFocusSession = async (): Promise<string> => {
  const response = await apiFetch("/api/v1/focus/sessions", {
    method: "POST",
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.detail || "The focus session could not be started.");
  }
  const result = await response.json();
  return result.session_id;
};

const completeSecureFocusSession = async (sessionId: string): Promise<FocusCompletion> => {
  const response = await apiFetch(
    `/api/v1/focus/sessions/${sessionId}/complete`,
    { method: "POST" },
  );
  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.detail || "The focus reward could not be verified.");
  }
  return response.json();
};

const abandonSecureFocusSession = () => {
  const sessionId = localStorage.getItem(FOCUS_SESSION_KEY);
  localStorage.removeItem(FOCUS_SESSION_KEY);
  if (!sessionId) return;

  void apiFetch(
    `/api/v1/focus/sessions/${sessionId}`,
    { method: "DELETE", keepalive: true },
    { retryAuth: false, redirectOnUnauthorized: false },
  ).catch(() => {
    // Local state is cleared even if the best-effort abandon request cannot be sent.
  });
};

export default function FocusModePage() {
  const router = useRouter();

  // Timer State
  const [timeLeft, setTimeLeft] = useState(WORK_TIME);
  const [isRunning, setIsRunning] = useState(false);
  const [mode, setMode] = useState<"work" | "break">("work");

  // Refs
  const endTimeRef = useRef<number | null>(null);
  const chimeRef = useRef<HTMLAudioElement | null>(null);
  const focusStartPendingRef = useRef(false);

  // Notes State
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const { isPlaying, isMuted, volume, togglePlayback, toggleMute, setVolume, refreshStream, streamStatus, retryStream } = useFlowSound();

  // Flashes the browser tab title when timer finishes on another tab
  const triggerTabAlert = (alertText: string) => {
    if (typeof document === "undefined") return;
    const originalTitle = document.title || "FlowStudy";
    let toggle = false;

    const interval = setInterval(() => {
      document.title = toggle ? originalTitle : alertText;
      toggle = !toggle;
    }, 1000);

    const cleanup = () => {
      clearInterval(interval);
      document.title = originalTitle;
      window.removeEventListener("focus", cleanup);
      document.removeEventListener("visibilitychange", onVisibility);
    };

    const onVisibility = () => {
      if (!document.hidden) cleanup();
    };

    window.addEventListener("focus", cleanup);
    document.addEventListener("visibilitychange", onVisibility);
  };

  useEffect(() => {
    chimeRef.current = new Audio("https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3");
    chimeRef.current.volume = 0.5;

    const initializeTimer = window.setTimeout(() => {
      const savedMode = localStorage.getItem("flowstudy_focus_mode") as "work" | "break" | null;
      if (savedMode) setMode(savedMode);

      const savedEndTime = localStorage.getItem("flowstudy_focus_endTime");
      const savedTimeLeft = localStorage.getItem("flowstudy_focus_timeLeft");

      if (savedEndTime) {
        const endTimestamp = parseInt(savedEndTime, 10);
        const now = Date.now();

        if (endTimestamp > now) {
          endTimeRef.current = endTimestamp;
          setTimeLeft(Math.ceil((endTimestamp - now) / 1000));
          setIsRunning(true);
        } else {
          setTimeLeft(0);
          setIsRunning(false);
          localStorage.removeItem("flowstudy_focus_endTime");
          localStorage.setItem("flowstudy_focus_timeLeft", "0");

          const focusSessionId = localStorage.getItem(FOCUS_SESSION_KEY);
          if ((savedMode ?? "work") === "work" && focusSessionId) {
            void completeSecureFocusSession(focusSessionId)
              .then((result) => {
                localStorage.removeItem(FOCUS_SESSION_KEY);
                showToast(`Deep work complete! +${result.xp_awarded} XP gained.`, "success");
              })
              .catch((err) => {
                showToast(err instanceof Error ? err.message : "XP verification failed.", "error");
              });
          }
        }
      } else if (savedTimeLeft !== null) {
        setTimeLeft(parseInt(savedTimeLeft, 10));
      } else {
        setTimeLeft(savedMode === "break" ? BREAK_TIME : WORK_TIME);
      }
    }, 0);

    const fetchNotes = async () => {
      try {
        const res = await apiFetch("/api/v1/users/me/notes");
        if (res.ok) {
          const data = await res.json();
          setNotes(data.notes || "");
        }
      } catch (err) {
        console.error("Failed to load notes", err);
      }
    };
    fetchNotes();

    return () => window.clearTimeout(initializeTimer);
  }, []);

  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (isRunning) {
      interval = setInterval(() => {
        if (endTimeRef.current) {
          const now = Date.now();
          const remaining = Math.ceil((endTimeRef.current - now) / 1000);

          if (remaining <= 0) {
            setTimeLeft(0);
            setIsRunning(false);

            localStorage.removeItem("flowstudy_focus_endTime");
            localStorage.setItem("flowstudy_focus_timeLeft", "0");

            trackEvent("session_completed", {
              mode: mode,
              duration_mins: mode === "work" ? WORK_TIME / 60 : BREAK_TIME / 60
            });

            if (chimeRef.current) {
              chimeRef.current.play().catch(e => console.error("Chime blocked by browser", e));
            }

            if (mode === "work") {
              const focusSessionId = localStorage.getItem(FOCUS_SESSION_KEY);
              if (focusSessionId) {
                void completeSecureFocusSession(focusSessionId)
                  .then((result) => {
                    localStorage.removeItem(FOCUS_SESSION_KEY);
                    showToast(
                      `Deep work complete! +${result.xp_awarded} XP gained. Time for a break.`,
                      "success",
                    );
                  })
                  .catch((err) => {
                    showToast(
                      err instanceof Error ? err.message : "XP verification failed.",
                      "error",
                    );
                  });
              } else {
                showToast("Deep work complete! Time for a break.", "success");
              }
            } else {
              showToast("Break is over! Ready to dive back in?", "success");
            }

            // Tab flashing & toast alert
            const alertTitle = mode === "work" ? "⏰ Deep Work Complete!" : "⏰ Break Over!";
            triggerTabAlert(alertTitle);

          } else {
            setTimeLeft(remaining);
            localStorage.setItem("flowstudy_focus_timeLeft", remaining.toString());
          }
        }
      }, 500);
    }

    return () => clearInterval(interval);
  }, [isRunning, mode]);

  const toggleTimer = async () => {
    if (isRunning) {
      setIsRunning(false);
      endTimeRef.current = null;
      localStorage.removeItem("flowstudy_focus_endTime");
      localStorage.setItem("flowstudy_focus_timeLeft", timeLeft.toString());

      trackEvent("session_paused", {
        mode: mode,
        time_remaining_sec: timeLeft
      });
    } else {
      if (focusStartPendingRef.current) return;
      const startingTime = timeLeft <= 0 ? (mode === "work" ? WORK_TIME : BREAK_TIME) : timeLeft;

      if (mode === "work" && !localStorage.getItem(FOCUS_SESSION_KEY)) {
        focusStartPendingRef.current = true;
        try {
          const focusSessionId = await startSecureFocusSession();
          localStorage.setItem(FOCUS_SESSION_KEY, focusSessionId);
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : "The focus session could not be started.",
            "error",
          );
          return;
        } finally {
          focusStartPendingRef.current = false;
        }
      }

      if (timeLeft <= 0) {
        setTimeLeft(startingTime);
      }

      setIsRunning(true);
      const endTimestamp = Date.now() + startingTime * 1000;
      endTimeRef.current = endTimestamp;
      localStorage.setItem("flowstudy_focus_endTime", endTimestamp.toString());

      trackEvent("session_started", {
        mode: mode,
        planned_duration_mins: startingTime / 60,
        is_resume: timeLeft > 0 && timeLeft < (mode === "work" ? WORK_TIME : BREAK_TIME)
      });
    }
  };

  const resetTimer = () => {
    if (isRunning || timeLeft < (mode === "work" ? WORK_TIME : BREAK_TIME)) {
      trackEvent("session_aborted", {
        mode: mode,
        time_remaining_sec: timeLeft,
        reason: "manual_reset"
      });
    }

    abandonSecureFocusSession();

    setIsRunning(false);
    endTimeRef.current = null;
    const defaultTime = mode === "work" ? WORK_TIME : BREAK_TIME;
    setTimeLeft(defaultTime);
    localStorage.removeItem("flowstudy_focus_endTime");
    localStorage.setItem("flowstudy_focus_timeLeft", defaultTime.toString());
  };

  const switchMode = (newMode: "work" | "break") => {
    abandonSecureFocusSession();
    setMode(newMode);
    localStorage.setItem("flowstudy_focus_mode", newMode);

    setIsRunning(false);
    endTimeRef.current = null;
    const defaultTime = newMode === "work" ? WORK_TIME : BREAK_TIME;
    setTimeLeft(defaultTime);
    localStorage.removeItem("flowstudy_focus_endTime");
    localStorage.setItem("flowstudy_focus_timeLeft", defaultTime.toString());
  };

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setNotes(val);
    setIsSaving(true);

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    debounceTimerRef.current = setTimeout(async () => {
      try {
        await apiFetch("/api/v1/users/me/notes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes: val })
        });
      } catch (err) {
        console.error("Failed to sync notes", err);
      }
      setIsSaving(false);
    }, 1000);
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const progressPercent = mode === "work"
    ? ((WORK_TIME - timeLeft) / WORK_TIME) * 100
    : ((BREAK_TIME - timeLeft) / BREAK_TIME) * 100;

  return (
    <div className="min-h-dvh bg-theme-main text-theme-text flex flex-col relative overflow-x-hidden transition-colors duration-500 selection:bg-theme-primary/30">
      <div className="theme-effect-bg"></div>

      {/* Ambient Background Glow */}
      <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] rounded-full blur-[150px] pointer-events-none -z-10 transition-colors duration-1000 ${mode === "work" ? "bg-theme-primary/10" : "bg-green-500/10"}`}></div>

      {/* Header */}
      <header className="w-full p-6 flex justify-between items-center z-10 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (isRunning) {
                trackEvent("session_aborted", {
                  mode: mode,
                  time_remaining_sec: timeLeft,
                  reason: "exited_focus_mode"
                });
              }
              abandonSecureFocusSession();
              router.push("/dashboard");
            }}
            className="p-2.5 glass-panel hover:bg-black/20 text-theme-muted hover:text-theme-text transition-all !rounded-xl active:scale-95 flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
            <span className="font-bold text-sm hidden sm:block">Exit Focus</span>
          </button>
        </div>
        <div className="text-xl font-extrabold text-transparent bg-clip-text bg-xp-gradient tracking-tight" style={{ fontFamily: 'var(--font-caveat), cursive' }}>
          FlowStudy
        </div>
      </header>

      {/* Main Grid */}
      <div className="flex-1 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-2 gap-8 px-6 py-8 z-10 min-h-[calc(100vh-120px)]">

        {/* Timer & Audio Column */}
        <div className="flex flex-col gap-8 h-full">

          {/* Pomodoro Timer */}
          <div className="glass-panel p-8 flex-1 flex flex-col items-center justify-center relative overflow-hidden min-h-[420px]">
            <div role="group" aria-label="Focus timer mode" className="flex gap-4 mb-10 z-10">
              <button
                type="button"
                aria-pressed={mode === "work"}
                onClick={() => switchMode("work")}
                className={`px-6 py-2.5 rounded-full font-bold text-sm tracking-wider uppercase transition-all ${mode === "work" ? "bg-theme-primary text-[var(--btn-text)] shadow-xp-glow" : "bg-black/20 text-theme-muted hover:text-theme-text"}`}
              >
                Deep Work
              </button>
              <button
                type="button"
                aria-pressed={mode === "break"}
                onClick={() => switchMode("break")}
                className={`px-6 py-2.5 rounded-full font-bold text-sm tracking-wider uppercase transition-all ${mode === "break" ? "bg-green-500 text-white shadow-[0_0_15px_rgba(34,197,94,0.4)]" : "bg-black/20 text-theme-muted hover:text-theme-text"}`}
              >
                Break
              </button>
            </div>

            <div className="relative w-64 h-64 md:w-80 md:h-80 flex items-center justify-center mb-10 z-10">
              <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeWidth="2" className="text-theme-border/50" />
                <circle
                  cx="50"
                  cy="50"
                  r="48"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className={`${mode === "work" ? "text-theme-primary" : "text-green-500"} transition-all duration-1000 ease-linear`}
                  strokeDasharray="301.59"
                  strokeDashoffset={301.59 - (301.59 * progressPercent) / 100}
                />
              </svg>

              <div className="text-center" role="timer" aria-live="off">
                <h1 aria-label={`${mode === "work" ? "Work" : "Break"} timer: ${formatTime(timeLeft)}`} className={`text-6xl md:text-8xl font-black tabular-nums tracking-tighter drop-shadow-lg ${mode === "work" ? "text-theme-text" : "text-green-400"}`}>
                  {formatTime(timeLeft)}
                </h1>
                <p className="text-theme-muted font-bold tracking-widest uppercase text-xs mt-2">
                  {mode === "work" ? "Stay Focused" : "Rest & Recharge"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 z-10">
              <button
                type="button"
                onClick={resetTimer}
                aria-label="Reset timer"
                className="w-12 h-12 flex items-center justify-center rounded-full glass-panel hover:bg-black/20 text-theme-muted hover:text-theme-text transition-all active:scale-95"
                title="Reset Timer"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
              </button>
              <button
                type="button"
                onClick={toggleTimer}
                className={`px-10 py-4 rounded-full font-bold text-lg tracking-wide transition-all shadow-lg active:scale-95 ${isRunning ? 'bg-black/40 text-theme-text border border-theme-border hover:bg-black/60' : mode === 'work' ? 'bg-theme-primary text-[var(--btn-text)] shadow-xp-glow' : 'bg-green-500 text-white shadow-[0_0_15px_rgba(34,197,94,0.4)]'}`}
              >
                {isRunning ? "Pause" : "Start"}
              </button>
            </div>
          </div>

          {/* FlowSound Radio */}
          <div className="glass-panel p-6 shrink-0 relative overflow-hidden group">
            <div className="absolute top-0 left-0 w-1 h-full bg-theme-primary opacity-75"></div>
            <div className="flex items-center justify-between mb-4 pl-2">
              <div>
                <h2 className="text-sm font-bold text-theme-text flex items-center gap-2">
                  <svg className="w-4 h-4 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" /></svg>
                  FlowSound Radio
                </h2>
                <p className="text-[10px] text-theme-muted uppercase tracking-wider font-semibold mt-0.5">Deep Focus Beats</p>
              </div>
              <div className="flex items-end gap-1 h-4">
                <span className={`w-1 bg-theme-primary rounded-t-sm transition-all duration-300 ${isPlaying ? 'h-full animate-[bounce_1s_infinite]' : 'h-1'}`}></span>
                <span className={`w-1 bg-theme-primary rounded-t-sm transition-all duration-300 ${isPlaying ? 'h-2/3 animate-[bounce_1s_infinite_0.2s]' : 'h-1'}`}></span>
                <span className={`w-1 bg-theme-primary rounded-t-sm transition-all duration-300 ${isPlaying ? 'h-full animate-[bounce_1s_infinite_0.4s]' : 'h-1'}`}></span>
              </div>
            </div>

            <div className="flex items-center gap-4 pl-2">
              <button type="button" onClick={refreshStream} aria-label="Refresh FlowSound track" title="Resync Live Stream" className="text-theme-muted hover:text-theme-text transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 11a8.1 8.1 0 0 0-14.7-4.7L3 8m0 0V3m0 5h5m-4 5a8.1 8.1 0 0 0 14.7 4.7L21 16m0 0v5m0-5h-5" /></svg>
              </button>
              <button
                type="button"
                onClick={togglePlayback}
                aria-label={isPlaying ? "Pause FlowSound" : "Play FlowSound"}
                className="w-12 h-12 shrink-0 rounded-full bg-theme-primary text-[var(--btn-text)] flex items-center justify-center shadow-xp-glow hover:opacity-90 active:scale-95 transition-all"
              >
                {isPlaying ? (
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" /></svg>
                ) : (
                  <svg className="w-5 h-5 ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                )}
              </button>

              <div className="flex-1 flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? "Unmute FlowSound" : "Mute FlowSound"}
                  className="text-theme-muted hover:text-theme-text transition-colors shrink-0"
                >
                  {isMuted ? (
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5L6 9H3v6h3l5 4V5zm8 5l-4 4m0-4l4 4" /></svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /></svg>
                  )}
                </button>
                <input
                  type="range"
                  aria-label="FlowSound volume"
                  min="0"
                  max="1"
                  step="0.001"
                  value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-black/40 rounded-lg appearance-none cursor-pointer focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--primary-color) ${volume * 100}%, rgba(0,0,0,0.4) ${volume * 100}%)`
                  }}
                />
              </div>

              <div className="ml-4 flex items-center gap-2">
                {streamStatus === 'retrying' && (
                  <span className="text-xs text-amber-400 uppercase font-semibold">Reconnecting…</span>
                )}
                {streamStatus === 'failed' && (
                  <>
                    <span className="text-xs text-rose-400 uppercase font-semibold">Stream disconnected</span>
                    <button type="button" onClick={retryStream} className="ml-2 px-3 py-1 text-xs bg-theme-primary text-[var(--btn-text)] rounded-full shadow-sm">Retry</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Notes Column */}
        <div className="glass-panel min-h-[500px] lg:min-h-0 lg:h-full flex flex-col overflow-hidden relative shadow-2xl">
          <div className="px-6 py-4 border-b border-theme-border bg-black/10 backdrop-blur-md flex justify-between items-center shrink-0">
            <h2 className="text-lg font-bold text-theme-text flex items-center gap-2">
              <svg className="w-5 h-5 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
              Focus Notes
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-theme-muted uppercase font-bold tracking-widest">
                {isSaving ? "Saving..." : "Synced"}
              </span>
              <span className={`w-2 h-2 rounded-full ${isSaving ? "bg-amber-500 animate-pulse" : "bg-green-500"}`}></span>
            </div>
          </div>
          <textarea
            value={notes}
            onChange={handleNotesChange}
            placeholder="Jot down quick thoughts, formulas, or tasks so you don't lose focus..."
            className="flex-1 w-full bg-transparent p-6 text-theme-text placeholder-theme-muted/50 focus:outline-none resize-none leading-relaxed custom-scrollbar"
            spellCheck="false"
          />
        </div>

      </div>
    </div>
  );
}
