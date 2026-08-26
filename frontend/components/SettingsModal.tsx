import { useState } from "react";
import { trackEvent } from "../lib/telemetry";
import AccessibleDialog from "./AccessibleDialog";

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
    const withScheme = /^\w+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const normalized = withScheme.replace(/^webcal:\/\//i, "https://");
    const parsed = new URL(normalized);
    return (
      parsed.protocol === "https:" &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.hash &&
      (!parsed.port || parsed.port === "443")
    );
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

  if (!isOpen) return null;

  const resetModalState = () => {
    setHasAttemptedSave(false);
  };

  const lmsName = dashboardData?.ui_settings?.lms_name || "LMS";
  const timetableLinkIsValid = isValidIcsLink(timetableUrl);
  const canvasLinkIsValid = isValidIcsLink(canvasUrl);
  const showTimetableError = hasAttemptedSave && Boolean(timetableUrl.trim()) && !timetableLinkIsValid;
  const showCanvasError = hasAttemptedSave && Boolean(canvasUrl.trim()) && !canvasLinkIsValid;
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

  return (
    <AccessibleDialog
      labelledBy="settings-dialog-title"
      describedBy="settings-dialog-description"
      onClose={closeModal}
      overlayClassName="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity"
      className="settings-modal-card glass-panel p-8 max-w-lg w-full max-h-[calc(100dvh-2rem)] overflow-y-auto custom-scrollbar relative animate-fade-in-up"
    >
        <div className="relative z-10">
          <h2 id="settings-dialog-title" className="text-2xl font-bold text-theme-text mb-2">Data Sync Settings</h2>
          <p id="settings-dialog-description" className="text-sm text-theme-muted mb-6">Paste your university ICS links here to sync your dashboard.</p>
          <div className="mb-6 p-4 glass-panel !rounded-xl !bg-black/20 shadow-inner">
            <h3 className="text-xs font-bold text-theme-text uppercase tracking-wider mb-3 flex items-center gap-2">
              <svg className="w-4 h-4 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Where to find these links
            </h3>
            <ul className="space-y-3 text-xs text-theme-muted leading-relaxed">
              <li><strong className="text-theme-primary">Timetable:</strong> Go to your university Timetable portal ➔ click <span className="text-theme-text">Subscribe / Export</span> ➔ copy the generated URL.</li>
              <li><strong className="text-theme-accent">Assignments:</strong> Go to the LMS Calendar (e.g., Canvas, Blackboard, Moodle) ➔ click <span className="text-theme-text">Calendar Feed</span> at the bottom right ➔ copy the URL.</li>
            </ul>
          </div>
          <div className="space-y-4">
            <div>
              <label htmlFor="settings-timetable-url" className="block text-xs font-semibold text-theme-primary uppercase tracking-wider mb-2">Timetable ICS Feed</label>
              <input
                id="settings-timetable-url"
                name="timetable-ics-url"
                type="url"
                autoComplete="url"
                value={timetableUrl}
                onChange={(e) => setTimetableUrl(e.target.value)}
                aria-invalid={showTimetableError}
                aria-describedby={showTimetableError ? "settings-timetable-error" : undefined}
                placeholder={dashboardData?.ui_settings?.timetable_placeholder || "https://timetable.your-uni.ac.uk/..."}
                className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:ring-1 transition-all shadow-inner ${
                  showTimetableError
                    ? "border-red-500/70 focus:border-red-500 focus:ring-red-500/50"
                    : "border-theme-border focus:border-theme-primary focus:ring-theme-primary"
                }`}
              />
              {showTimetableError && (
                <p id="settings-timetable-error" role="alert" className="mt-2 text-xs font-semibold text-red-400">Enter a valid university calendar URL.</p>
              )}
            </div>
            <div>
              <label htmlFor="settings-lms-url" className="block text-xs font-semibold text-theme-accent uppercase tracking-wider mb-2">{lmsName} ICS Feed</label>
              <input
                id="settings-lms-url"
                name="lms-ics-url"
                type="url"
                autoComplete="url"
                value={canvasUrl}
                onChange={(e) => setCanvasUrl(e.target.value)}
                aria-invalid={showCanvasError}
                aria-describedby={showCanvasError ? "settings-lms-error" : undefined}
                placeholder={dashboardData?.ui_settings?.lms_placeholder || "https://your-uni.instructure.com/..."}
                className={`w-full bg-black/40 border rounded-xl px-4 py-3 text-sm text-theme-text placeholder-gray-500 focus:outline-none focus:ring-1 transition-all shadow-inner ${
                  showCanvasError
                    ? "border-red-500/70 focus:border-red-500 focus:ring-red-500/50"
                    : "border-theme-border focus:border-theme-accent focus:ring-theme-accent"
                }`}
              />
              {showCanvasError && (
                <p id="settings-lms-error" role="alert" className="mt-2 text-xs font-semibold text-red-400">Enter a valid university calendar URL.</p>
              )}
            </div>
          </div>
          <div className="mt-8 flex justify-end items-center gap-3">
            {saveSuccess && (
              <div role="status" aria-live="polite" className="text-sm font-semibold text-green-500 flex items-center gap-2 mr-auto bg-green-500/10 px-3 py-1.5 rounded-lg border border-green-500/20">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                Links Saved
              </div>
            )}
            <button type="button" onClick={closeModal} className="px-5 py-2.5 rounded-xl text-sm font-medium text-theme-muted hover:text-theme-text hover:bg-black/20 transition-colors">Cancel</button>
            <button type="button" onClick={handleSave} disabled={isSavingSettings || !hasTextInput} className="px-5 py-2.5 bg-theme-primary hover:opacity-90 text-[var(--btn-text)] text-sm font-bold rounded-xl shadow-xp-glow transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95">
              {isSavingSettings ? "Saving..." : "Save Links"}
            </button>
          </div>
        </div>
    </AccessibleDialog>
  );
}
