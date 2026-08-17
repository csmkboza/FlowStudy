import { useRef, useState } from "react";
import { trackEvent } from "../lib/telemetry";

type DashboardUiSettings = {
  lms_name?: string;
  timetable_placeholder?: string;
  lms_placeholder?: string;
};

type DashboardData = {
  ui_settings?: DashboardUiSettings;
};

type SettingsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  dashboardData?: DashboardData | null;
  timetableUrl: string;
  canvasUrl: string;
  setTimetableUrl: (value: string) => void;
  setCanvasUrl: (value: string) => void;
  onSave: () => Promise<void> | void;
  isSavingSettings: boolean;
  saveSuccess: boolean;
};

export const isValidIcsLink = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return true;

  try {
    const normalized = /^\w+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(normalized);
    const hostname = parsed.hostname.toLowerCase();
    const isAllowedProtocol = ["http:", "https:", "webcal:"].includes(parsed.protocol);
    const hasUniversityDomain = hostname.includes(".ac.uk") || hostname === "localhost" || hostname === "127.0.0.1";

    return isAllowedProtocol && hasUniversityDomain;
  } catch {
    return false;
  }
};

export default function SettingsModal({
  isOpen,
  onClose,
  dashboardData,
  timetableUrl,
  canvasUrl,
  setTimetableUrl,
  setCanvasUrl,
  onSave,
  isSavingSettings,
  saveSuccess,
}: SettingsModalProps) {
  const [hasAttemptedSave, setHasAttemptedSave] = useState(false);
  const modalInteractionStartRef = useRef(false);

  if (!isOpen) return null;

  const resetModalState = () => {
    setHasAttemptedSave(false);
    modalInteractionStartRef.current = false;
  };

  const lmsName = dashboardData?.ui_settings?.lms_name || "LMS";
  const timetableLinkIsValid = isValidIcsLink(timetableUrl);
  const canvasLinkIsValid = isValidIcsLink(canvasUrl);
  const showTimetableError = hasAttemptedSave && timetableUrl.trim() && !timetableLinkIsValid;
  const showCanvasError = hasAttemptedSave && canvasUrl.trim() && !canvasLinkIsValid;
  const hasInvalidLink = !timetableLinkIsValid || !canvasLinkIsValid;
  const hasTextInput = timetableUrl.trim().length > 0 || canvasUrl.trim().length > 0;

  const handleSave = () => {
    setHasAttemptedSave(true);
    if (!hasTextInput || hasInvalidLink) return;

    trackEvent("integrations_updated", {
      canvas_linked: canvasUrl.trim().length > 0,
      timetable_linked: timetableUrl.trim().length > 0
    });

    onSave();
  };

  const closeModal = () => {
    resetModalState();
    setTimetableUrl("");
    setCanvasUrl("");
    onClose();
  };

  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (modalInteractionStartRef.current) {
      modalInteractionStartRef.current = false;
      return;
    }

    if (event.target !== event.currentTarget) return;
    closeModal();
  };

  const handleModalPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    modalInteractionStartRef.current = true;
    event.stopPropagation();
  };

  const handleModalClick = (event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity"
      onClick={handleBackdropClick}
    >
      <div
        className="settings-modal-card glass-panel p-8 max-w-lg w-full relative overflow-hidden animate-fade-in-up"
        onPointerDown={handleModalPointerDown}
        onClick={handleModalClick}
      >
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
              <input
                type="text"
                value={timetableUrl}
                onChange={(e) => setTimetableUrl(e.target.value)}
                placeholder={dashboardData?.ui_settings?.timetable_placeholder || "https://timetable.your-uni.ac.uk/..."}
                className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:ring-1 transition-all shadow-inner ${
                  showTimetableError
                    ? "border-red-500/70 focus:border-red-500 focus:ring-red-500/50"
                    : "border-theme-border focus:border-theme-primary focus:ring-theme-primary"
                }`}
              />
              {showTimetableError && (
                <p className="mt-2 text-xs font-semibold text-red-400">Invalid Link</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-theme-accent uppercase tracking-wider mb-2">{lmsName} ICS Feed</label>
              <input
                type="text"
                value={canvasUrl}
                onChange={(e) => setCanvasUrl(e.target.value)}
                placeholder={dashboardData?.ui_settings?.lms_placeholder || "https://your-uni.instructure.com/..."}
                className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:ring-1 transition-all shadow-inner ${
                  showCanvasError
                    ? "border-red-500/70 focus:border-red-500 focus:ring-red-500/50"
                    : "border-theme-border focus:border-theme-accent focus:ring-theme-accent"
                }`}
              />
              {showCanvasError && (
                <p className="mt-2 text-xs font-semibold text-red-400">Invalid Link</p>
              )}
            </div>
          </div>
          <div className="mt-8 flex justify-end items-center gap-3">
            {saveSuccess && (
              <div className="text-sm font-semibold text-green-500 flex items-center gap-2 mr-auto bg-green-500/10 px-3 py-1.5 rounded-lg border border-green-500/20">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                Links Saved
              </div>
            )}
            <button onClick={closeModal} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:text-theme-text hover:bg-black/20 transition-colors">Cancel</button>
            <button onClick={handleSave} disabled={isSavingSettings || !hasTextInput} className="px-5 py-2.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95">
              {isSavingSettings ? "Saving..." : "Save Links"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
