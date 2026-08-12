"use client";

import { memo } from "react";
import { LANDING_FEATURES } from "../lib/constants";

export default memo(function FeatureGrid() {
  return (
    <section className="mt-24 md:mt-40 grid grid-cols-1 md:grid-cols-3 gap-6 text-left relative z-20">
      {LANDING_FEATURES.map((feature, i) => (
        <div
          key={feature.title}
          className="animate-fade-in-up glass-panel p-8 hover:-translate-y-2 group active:scale-[0.98] hover:shadow-xp-glow hover:border-theme-primary/50 transition-all duration-300"
          style={{ animationDelay: `${(i + 1) * 150}ms` }}
        >
          <div className="w-14 h-14 bg-theme-primary/20 border border-theme-primary/30 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-all duration-300 shadow-inner group-hover:bg-theme-primary/40">
            <svg className="w-7 h-7 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">{feature.icon}</svg>
          </div>
          <h2 className="text-xl font-bold text-theme-text mb-3 group-hover:text-theme-primary transition-colors">{feature.title}</h2>
          <p className="text-theme-muted text-sm leading-relaxed font-medium transition-colors">{feature.desc}</p>
        </div>
      ))}
    </section>
  );
});