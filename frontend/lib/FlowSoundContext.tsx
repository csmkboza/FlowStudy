"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

type FlowSoundContextValue = {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  // streamStatus: 'idle' | 'playing' | 'retrying' | 'failed'
  streamStatus: string;
  togglePlayback: () => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
  refreshStream: () => void;
  retryStream: () => void;
};

const FlowSoundContext = createContext<FlowSoundContextValue | null>(null);

export function FlowSoundProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolumeState] = useState(0.5);

  const retryRef = useRef(0);
  const retryTimersRef = useRef<number[]>([]);
  const [streamStatus, setStreamStatus] = useState<'idle' | 'playing' | 'retrying' | 'failed'>('idle');

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = volume;
    audio.muted = isMuted;

    const handlePlay = () => {
      // reset retry counter on successful play
      retryRef.current = 0;
      setIsPlaying(true);
      setStreamStatus('playing');
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flowSound:playing'));
    };
    const handlePause = () => {
      setIsPlaying(false);
      setStreamStatus('idle');
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flowSound:idle'));
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setStreamStatus('idle');
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flowSound:idle'));
    };
    const handleError = (e: ErrorEvent) => {
      // Prefer warn for recoverable stream issues; include message when available
      console.warn("FlowSound stream error. Retrying...", e?.message ?? e);
      setIsPlaying(false);

      const maxRetries = 3;
      if (retryRef.current >= maxRetries) {
        // downgrade to warn and expose failed status for UI to react
        console.warn("FlowSound: max retries reached. Giving up.");
        setStreamStatus('failed');
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flowSound:failed'));
        return;
      }

      const delay = 1000 * Math.pow(2, retryRef.current); // exponential backoff: 1s, 2s, 4s
      retryRef.current += 1;
      setStreamStatus('retrying');
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flowSound:retrying'));

      const timerId = window.setTimeout(() => {
        const a = audioRef.current;
        if (!a) return;
        try {
          a.load();
          // only attempt play if consumer intended playback
          if (isPlaying) {
            a.play().catch((err) => {
              // ignore AbortError which often means play was interrupted by pause()
              if (err && (err.name === "AbortError" || /interrupted by a call to pause/i.test(err.message || ""))) {
                return;
              }
              console.error("FlowSound retry play failed:", err);
            });
          }
        } catch (err) {
          console.error("FlowSound retry failed:", err);
        }
      }, delay);

      retryTimersRef.current.push(timerId);
    };

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      // clear any scheduled retries
      retryTimersRef.current.forEach((id) => clearTimeout(id));
      retryTimersRef.current = [];
    };
    // include isPlaying so retries respect the user's current intent
  }, [volume, isMuted, isPlaying]);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      // pause may interrupt an in-flight play() resulting in an AbortError — that's normal
      audio.pause();
    } else {
      if (audio.readyState === 0) audio.load();
      audio.play().catch((err) => {
        // Ignore AbortError caused by immediate interruption (pause called right after play)
        if (err && (err.name === "AbortError" || /interrupted by a call to pause/i.test(err.message || ""))) {
          return;
        }
        console.error("Playback failed:", err);
      });
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (audioRef.current) {
      audioRef.current.muted = nextMuted;
    }
  };

  const setVolume = (nextVolume: number) => {
    const clampedVolume = Math.min(1, Math.max(0, nextVolume));
    setVolumeState(clampedVolume);
    setIsMuted(clampedVolume === 0);
    if (audioRef.current) {
      audioRef.current.volume = clampedVolume;
      audioRef.current.muted = clampedVolume === 0;
    }
  };

  const refreshStream = () => {
    const audio = audioRef.current;
    if (!audio) return;
    // clear pending retries and reset counter when explicitly refreshing
    try {
      // retryRefs live above in the component scope; reset the counter so retries start fresh
      retryRef.current = 0;
      retryTimersRef.current.forEach((id) => clearTimeout(id));
      retryTimersRef.current = [];
    } catch {}
    audio.load();
    if (isPlaying) {
      setStreamStatus('retrying');
      audio.play().catch((err) => {
        if (err && (err.name === "AbortError" || /interrupted by a call to pause/i.test(err.message || ""))) return;
        console.error("Refresh playback failed:", err);
      });
    }
  };

  const retryStream = () => {
    // manual trigger to reset retry state and attempt to restart stream immediately
    const audio = audioRef.current;
    if (!audio) return;
    retryRef.current = 0;
    retryTimersRef.current.forEach((id) => clearTimeout(id));
    retryTimersRef.current = [];
    setStreamStatus('retrying');
    audio.load();
    if (isPlaying) {
      audio.play().catch((err) => {
        if (err && (err.name === "AbortError" || /interrupted by a call to pause/i.test(err.message || ""))) return;
        console.error("Retry playback failed:", err);
      });
    }
n    // announce to the page that a manual retry was triggered
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('flowSound:manualRetry'));
    }
  };

  // Auto-retry when network comes back online: if previously failed, attempt immediate retry and notify the page for toast UI
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      if (streamStatus === 'failed') {
        // Attempt immediate retry using existing helper
        retryStream();
        window.dispatchEvent(new CustomEvent('flowSound:autoretry'));
      } else {
        window.dispatchEvent(new CustomEvent('flowSound:online'));
      }
    };
    const onOffline = () => {
      window.dispatchEvent(new CustomEvent('flowSound:offline'));
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [streamStatus, isPlaying]);

  return (
    <FlowSoundContext.Provider value={{ isPlaying, isMuted, volume, streamStatus, togglePlayback, toggleMute, setVolume, refreshStream, retryStream }}>
      <audio
        ref={audioRef}
        src="https://ice1.somafm.com/groovesalad-128-mp3" 
        preload="none"
        crossOrigin="anonymous"
      />
      {children}
    </FlowSoundContext.Provider>
  );
}

export function useFlowSound() {
  const context = useContext(FlowSoundContext);
  if (!context) throw new Error("useFlowSound must be used within FlowSoundProvider");
  return context;
}