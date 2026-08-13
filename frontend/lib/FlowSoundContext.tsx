"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { showToast } from "../components/GlobalToast";

type StreamStatus = "idle" | "playing" | "retrying" | "failed";

type FlowSoundContextValue = {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  streamStatus: StreamStatus;
  togglePlayback: () => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
  refreshStream: () => void;
  retryStream: () => void;
};

const FlowSoundContext = createContext<FlowSoundContextValue | null>(null);

// Lofi Cafe Direct MP3 Stream[cite: 7]
const STREAM_URL = "https://radio.loficafe.net/listen/studying/radio.mp3";
const MAX_RETRIES = 3;

export function FlowSoundProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolumeState] = useState(0.5);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>("idle");
  
  const retryCountRef = useRef(0);
  const intentionalActionRef = useRef(false);
  const shieldTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const raiseShield = () => {
    intentionalActionRef.current = true;
    if (shieldTimeoutRef.current) clearTimeout(shieldTimeoutRef.current);
  };

  const lowerShieldSafely = (toastMessage?: string | Event) => {
    if (shieldTimeoutRef.current) clearTimeout(shieldTimeoutRef.current);
    shieldTimeoutRef.current = setTimeout(() => {
      intentionalActionRef.current = false;
      if (typeof toastMessage === "string") {
        showToast(toastMessage, "success");
      }
    }, 2500); 
  };

  // 1. Initial Mount Sync (Runs once to prevent volume/mute mismatch)
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = isMuted;
    }
  }, []);

  // 2. Stable Event Listener Bindings (Will not re-bind when sliding volume)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handlePlay = () => {
      if (retryCountRef.current > 0) {
        showToast("FlowSound reconnected seamlessly.", "success");
      }
      setIsPlaying(true);
      setStreamStatus("playing");
      retryCountRef.current = 0; 
    };

    const handlePause = () => {
      setIsPlaying(false);
      setStreamStatus((prev) => prev !== "failed" ? "idle" : prev);
    };

    const handleError = (e: Event) => {
      const mediaError = audio.error;
      
      if (intentionalActionRef.current || mediaError?.code === MediaError.MEDIA_ERR_ABORTED) {
        return;
      }

      console.warn(`FlowSound stream interrupted [Code: ${mediaError?.code || 'N/A'}]: ${mediaError?.message || 'Network/Decode failure'}`);
      setIsPlaying(false);
      
      if (retryCountRef.current < MAX_RETRIES) {
        setStreamStatus("retrying");
        showToast(`Stream interrupted. Reconnecting (Attempt ${retryCountRef.current + 1}/${MAX_RETRIES})...`, "info");
        retryCountRef.current += 1;
        
        setTimeout(() => {
          if (!audioRef.current) return;
          raiseShield();
          
          audioRef.current.src = STREAM_URL;
          audioRef.current.load();
          audioRef.current.play()
            .then(() => lowerShieldSafely())
            .catch(() => lowerShieldSafely());
        }, 2000);
        
      } else {
        console.error("FlowSound: max retries reached. Giving up.");
        setStreamStatus("failed");
        showToast("FlowSound stream disconnected. Please retry manually.", "error");
        window.dispatchEvent(new Event("flowSound:failed"));
      }
    };

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("error", handleError);
    };
  }, []);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;

    raiseShield();

    if (isPlaying) {
      audio.pause();
      lowerShieldSafely();
    } else {
      if (streamStatus === "failed" || audio.error || audio.readyState === 0) {
         audio.src = STREAM_URL;
         audio.load();
      }
      
      audio.play()
        .then(() => lowerShieldSafely())
        .catch((err) => {
          console.error("Playback failed:", err);
          lowerShieldSafely();
          setStreamStatus("failed");
          showToast("Playback blocked by browser. Please try again.", "error");
        });
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (audioRef.current) audioRef.current.muted = nextMuted;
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
    
    showToast("Resyncing stream...", "info");
    raiseShield();
    const wasPlaying = isPlaying;
    
    audio.pause();
    
    audio.src = STREAM_URL; 
    audio.load();
    
    if (wasPlaying) {
      audio.play()
        .then(() => lowerShieldSafely("Stream successfully refreshed and synced!"))
        .catch((err) => {
          console.warn("Refresh playback encountered a hiccup:", err);
          lowerShieldSafely();
          setStreamStatus("failed");
          showToast("Failed to seamlessly reconnect.", "error");
        });
    } else {
      lowerShieldSafely("Stream buffer reset successfully.");
    }
  };

  const retryStream = () => {
    showToast("Attempting to restore audio connection...", "info");
    retryCountRef.current = 0; 
    setStreamStatus("idle");
    refreshStream();
    if (!isPlaying) togglePlayback();
  };

  return (
    <FlowSoundContext.Provider value={{ isPlaying, isMuted, volume, streamStatus, togglePlayback, toggleMute, setVolume, refreshStream, retryStream }}>
      <audio
        ref={audioRef}
        src={STREAM_URL}
        preload="none"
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