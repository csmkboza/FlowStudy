"use client";

import { APP_THEMES } from "../lib/constants";

interface ThemeModalProps {
  currentTheme: string;
  setCurrentTheme: (theme: string) => void;
  handleSaveTheme: () => void;
  closeModal: () => void;
}

export default function ThemeModal({
  currentTheme,
  setCurrentTheme,
  handleSaveTheme,
  closeModal,
}: ThemeModalProps) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity" onClick={closeModal}>
      <div className="glass-panel p-8 max-w-md w-full relative overflow-hidden animate-fade-in-up" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-6 relative z-10">
          <h3 className="text-2xl font-bold text-theme-text">Application Theme</h3>
          <button onClick={closeModal} className="text-theme-muted hover:text-theme-text transition-colors active:scale-95 text-xl">✕</button>
        </div>
        
        <div className="grid grid-cols-2 gap-3 relative z-10">
          {APP_THEMES.map((theme) => {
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
  );
}