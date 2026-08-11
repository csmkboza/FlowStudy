"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

type FlowSoundContextValue = {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  togglePlayback: () => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
  refreshStream: () => void;
};

const FlowSoundContext = createContext<FlowSoundContextValue | null>(null);

export function FlowSoundProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolumeState] = useState(0.5);

  // Sync state with the physical audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Apply initial defaults
    audio.volume = volume;
    audio.muted = isMuted;

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => setIsPlaying(false);
    const handleError = (e: ErrorEvent) => {
      console.error("FlowSound stream error. Retrying...", e);
      setIsPlaying(false);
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
    };
  }, [volume, isMuted]);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
    } else {
      // If paused for a long time, the buffer goes stale. Load grabs the live edge.
      if (audio.readyState === 0) audio.load();
      audio.play().catch((err) => console.error("Playback failed:", err));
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

  // Live radio streams don't have "tracks", they just need to be re-synced to live.
  const refreshStream = () => {
    const audio = audioRef.current;
    if (!audio) return;
    
    audio.load(); // Dumps old buffer, fetches live edge
    if (isPlaying) {
      audio.play().catch((err) => console.error("Refresh playback failed:", err));
    }
  };

  return (
    <FlowSoundContext.Provider value={{ isPlaying, isMuted, volume, togglePlayback, toggleMute, setVolume, refreshStream }}>
      {/* 
        Native mounting prevents React 18 Strict Mode from double-spawning Ghost Audio objects.
        It also properly connects to the OS/Mobile hardware media controls. 
      */}
      <audio
        ref={audioRef}
        src="https://ice1.somafm.com/groovesalad-128-aac"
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