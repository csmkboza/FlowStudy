import React from "react";

export const APP_THEMES = [
  { id: "default", label: "Glassmorphism", hex: "#a855f7", shadow: "rgba(168,85,247,0.4)" },
  { id: "ice", label: "Arctic Frost", hex: "#38bdf8", shadow: "rgba(56,189,248,0.4)" },
  { id: "sakura", label: "Midnight Blossom", hex: "#ffb7c5", shadow: "rgba(255,183,197,0.6)" },
  { id: "amber", label: "Cyber Terminal", hex: "#ffb000", shadow: "rgba(255,176,0,0.5)" }
];

export const LANDING_FEATURES = [
  {
    title: "Live ICS Integration",
    desc: "Sync your specific university timetable directly to your dashboard. Never miss a lecture or room change again.",
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
  },
  {
    title: "The Challenge Arena",
    desc: "Instantly generate tailored multiple-choice quizzes based on your current modules. Test your knowledge under pressure.",
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
  },
  {
    title: "Rank Progression",
    desc: "Turn studying into a game. Earn XP by clearing challenges, track your daily flow state, and climb from Novice to Void Walker.",
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
  }
];