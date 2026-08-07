"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// --- Types & Config ---
type Question = {
  id: number;
  type: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
};

const DIFFICULTY_SETTINGS = {
  easy: { timeLimit: 60, xpMin: 10, xpMax: 15 },
  medium: { timeLimit: 45, xpMin: 20, xpMax: 30 },
  hard: { timeLimit: 30, xpMin: 40, xpMax: 50 },
};

export default function ChallengeArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const moduleName = searchParams.get("module") || "General Studies";
  const topics = searchParams.get("topics")?.split(",") || ["Core Concepts"];
  const difficulty = (searchParams.get("diff") || "medium") as keyof typeof DIFFICULTY_SETTINGS;
  const config = DIFFICULTY_SETTINGS[difficulty];
  
  // Game State
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  const [timeLeft, setTimeLeft] = useState(config.timeLimit);
  const [showExitWarning, setShowExitWarning] = useState(false);

  // 1. Fetch AI Questions
  useEffect(() => {
    const fetchQuestions = async () => {
      try {
        const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
        const res = await fetch("http://localhost:8000/api/v1/challenge/generate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            module_name: moduleName,
            topics: topics,
            question_count: 5,
            difficulty: difficulty
          })
        });
        
        if (!res.ok) throw new Error("The AI failed to construct the arena.");
        
        const data = await res.json();
        
        if (!data.questions || data.questions.length === 0) {
          throw new Error("Received an invalid challenge structure.");
        }
        
        setQuestions(data.questions);
        setIsLoading(false);
      } catch (err) {
        console.error("Failed to generate arena", err);
        setError(err instanceof Error ? err.message : "An unknown error occurred.");
        setIsLoading(false);
      }
    };
    fetchQuestions();
  }, [moduleName, topics, difficulty]);

  // 2. Timer Logic
  useEffect(() => {
    if (isLoading || error || isFinished || selectedAnswer) return;
    
    if (timeLeft <= 0) {
      setSelectedAnswer("TIMEOUT");
      setIsCorrect(false);
      return;
    }

    const timer = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [timeLeft, isLoading, error, isFinished, selectedAnswer]);

  const handleSelect = (option: string) => {
    if (selectedAnswer !== null) return; 
    
    setSelectedAnswer(option);
    const correct = option === questions[currentIndex].correctAnswer;
    setIsCorrect(correct);
    
    if (correct) {
      const xpGained = Math.floor(Math.random() * (config.xpMax - config.xpMin + 1)) + config.xpMin;
      setEarnedXp(prev => prev + xpGained);
    }
  };

  const handleNext = async () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex(prev => prev + 1);
      setSelectedAnswer(null);
      setIsCorrect(null);
      setTimeLeft(config.timeLimit);
    } else {
      setIsFinished(true);
      
      try {
        const token = localStorage.getItem("flowstudy_token") || localStorage.getItem("token") || localStorage.getItem("access_token");
        await fetch("http://localhost:8000/api/v1/users/xp", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ xp_gained: earnedXp })
        });
      } catch (err) {
        console.error("Failed to save XP", err);
      }
      
      setTimeout(() => router.push("/dashboard"), 3500);
    }
  };

  // --- Early Return: Loading State ---
  if (isLoading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text transition-colors duration-500 relative">
        <div className="theme-effect-bg"></div>
        <div className="relative flex items-center justify-center mb-6 z-10">
          <div className="absolute inset-0 rounded-full bg-theme-primary/20 blur-2xl animate-pulse"></div>
          <div className="w-16 h-16 border-4 border-theme-primary/20 border-t-theme-primary rounded-full animate-spin shadow-xp-glow"></div>
        </div>
        <p className="text-xl font-bold tracking-widest animate-pulse text-theme-muted z-10">CONSTRUCTING ARENA...</p>
      </div>
    );
  }

  // --- Early Return: Error State ---
  if (error) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text p-6 transition-colors duration-500 relative">
        <div className="theme-effect-bg"></div>
        <div className="glass-panel !bg-red-500/10 !border-red-500/30 p-8 text-center max-w-md w-full z-10">
          <svg className="w-12 h-12 text-red-500 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h2 className="text-xl font-bold text-theme-text mb-2">Arena Construction Failed</h2>
          <p className="text-red-500 mb-8 font-medium leading-relaxed drop-shadow-sm">{error}</p>
          <button onClick={() => router.push('/dashboard')} className="w-full glass-panel hover:brightness-110 text-theme-text font-bold py-3 transition-all active:scale-95">
            Flee to Dashboard
          </button>
        </div>
      </div>
    );
  }

  // --- Early Return: Finished State ---
  if (isFinished) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text relative overflow-hidden transition-colors duration-500">
        <div className="theme-effect-bg"></div>
        <div className="absolute inset-0 bg-theme-primary/10 animate-pulse z-0"></div>
        <h1 className="text-5xl md:text-7xl font-extrabold tracking-widest text-transparent bg-clip-text bg-xp-gradient mb-6 z-10 scale-110 transition-transform duration-1000 text-center drop-shadow-lg">
          CHALLENGE CLEARED
        </h1>
        <p className="text-2xl font-bold text-theme-muted z-10 drop-shadow-md">+{earnedXp} XP Earned</p>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const progressPercent = ((currentIndex) / questions.length) * 100;

  // --- Main Render ---
  return (
    <div className="min-h-screen bg-theme-main text-theme-text flex flex-col relative overflow-hidden transition-colors duration-500">
      
      {/* Dynamic Ambient Background Layer */}
      <div className="theme-effect-bg"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-theme-primary/5 rounded-full blur-[120px] pointer-events-none -z-10"></div>

      {/* Exit Warning Modal */}
      {showExitWarning && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
          <div className="glass-panel p-8 max-w-sm w-full text-center animate-fade-in-up">
            <h3 className="text-xl font-bold text-theme-text mb-2">Exit Challenge?</h3>
            <p className="text-sm text-theme-muted mb-8">Are you sure? Progress will be lost and no XP will be gained.</p>
            <div className="flex gap-4">
              <button onClick={() => setShowExitWarning(false)} className="flex-1 py-3 glass-panel hover:brightness-110 text-theme-text font-bold transition-all active:scale-95">Cancel</button>
              <button onClick={() => router.push("/dashboard")} className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-colors active:scale-95">Flee</button>
            </div>
          </div>
        </div>
      )}

      {/* Top HUD */}
      <div className="w-full max-w-3xl mx-auto px-6 py-8 relative z-10">
        <div className="flex items-center gap-6">
          <button onClick={() => setShowExitWarning(true)} className="text-theme-muted hover:text-theme-text transition-colors text-2xl font-bold hover:scale-110 active:scale-95" aria-label="Exit Arena">✕</button>
          <div className="flex-1 h-3 bg-black/20 rounded-full border border-theme-border overflow-hidden shadow-inner">
            <div className="h-full bg-xp-gradient shadow-xp-glow transition-all duration-500 ease-out" style={{ width: `${progressPercent}%` }}></div>
          </div>
          {/* Timer Display */}
          <div className={`font-mono text-2xl font-bold tabular-nums transition-colors duration-300 ${timeLeft <= 10 ? 'text-red-500 animate-pulse drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]' : 'text-theme-primary drop-shadow-[0_0_8px_var(--color-theme-primary)]'}`}>
            0:{timeLeft.toString().padStart(2, '0')}
          </div>
        </div>
      </div>

      {/* Main Question Area */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 max-w-3xl mx-auto w-full pb-20 relative z-10">
        <h2 className="text-2xl md:text-3xl font-bold text-theme-text mb-10 text-center leading-relaxed drop-shadow-md">
          {currentQuestion.question}
        </h2>

        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4">
          {currentQuestion.options.map((option: string) => {
            let btnStyle = "glass-panel hover:border-theme-primary/50 text-theme-text hover:brightness-110";
            if (selectedAnswer === option) {
              btnStyle = isCorrect ? "glass-panel !bg-green-500/20 !border-green-500 text-green-500 !shadow-[0_0_20px_rgba(34,197,94,0.3)]" : "glass-panel !bg-red-500/20 !border-red-500 text-red-500 !shadow-[0_0_20px_rgba(239,68,68,0.3)]";
            } else if (selectedAnswer && option === currentQuestion.correctAnswer) {
              btnStyle = "glass-panel !bg-green-500/10 !border-green-500/50 text-green-500"; 
            }

            return (
              <button
                key={option}
                onClick={() => handleSelect(option)}
                disabled={selectedAnswer !== null}
                className={`p-6 text-left font-medium text-lg transition-all duration-300 ${btnStyle} ${selectedAnswer === null ? 'active:scale-[0.98]' : ''}`}
              >
                {option}
              </button>
            );
          })}
        </div>

        {selectedAnswer && (
          <div className="w-full mt-12 animate-fade-in-up">
            <div className={`p-6 glass-panel !border-2 mb-8 ${isCorrect ? '!border-green-500/50 !bg-green-500/10' : '!border-red-500/50 !bg-red-500/10'}`}>
              <p className="text-sm md:text-base text-theme-text leading-relaxed drop-shadow-sm">
                <span className={`font-bold mr-2 tracking-wide uppercase ${isCorrect ? 'text-green-500' : 'text-red-500'}`}>
                  {isCorrect ? "Spot on!" : selectedAnswer === "TIMEOUT" ? "Time's Up!" : "Not quite."}
                </span>
                {currentQuestion.explanation}
              </p>
            </div>
            <button onClick={handleNext} className="w-full py-4 rounded-theme font-bold text-white bg-theme-primary hover:opacity-90 transition-all shadow-xp-glow active:scale-[0.98]">
              {currentIndex + 1 < questions.length ? "Next Question" : "Complete Challenge"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}