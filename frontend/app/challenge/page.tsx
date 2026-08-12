"use client";

import { useState, useEffect, Suspense } from "react";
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
  easy: { timeLimit: 60, xpMax: 15 },
  medium: { timeLimit: 45, xpMax: 30 },
  hard: { timeLimit: 30, xpMax: 50 },
};

const MAX_DAILY_ARENAS = 3;

function ChallengeArenaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const moduleName = searchParams.get("module") || "General Studies";
  
  // FIX: Grab the raw string here to prevent infinite re-renders in useEffect
  const rawTopics = searchParams.get("topics"); 
  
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

  // 1. Fetch AI Questions & Enforce Daily Limits
  useEffect(() => {
    const fetchQuestions = async () => {
      try {
        // Parse the topics array inside the effect
        const topicsArray = rawTopics?.split(",") || ["Core Concepts"];

        const today = new Date().toISOString().split('T')[0];
        const lastArenaDate = localStorage.getItem("flowstudy_arena_date");
        const arenaCount = parseInt(localStorage.getItem("flowstudy_arena_count") || "0");

        if (lastArenaDate === today && arenaCount >= MAX_DAILY_ARENAS) {
          throw new Error("DAILY_LIMIT");
        }

        // --- Check session cache first to prevent reload API exhaustion ---
        const cachedArena = sessionStorage.getItem("flowstudy_current_arena");
        if (cachedArena) {
          setQuestions(JSON.parse(cachedArena));
          setIsLoading(false);
          return; // Exit early, do not hit the API
        }
        // ------------------------------------------------------------------

        const token = localStorage.getItem("flowstudy_token");
        
        const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me`, { headers: { "Authorization": `Bearer ${token}` } });
        const userData = await userRes.json();

        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/challenge/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({
            module_name: moduleName,
            topics: topicsArray,
            question_count: 5,
            difficulty: difficulty,
            course: userData.course || "General Studies",
            level: userData.level || 1
          })
        });
        
        if (!res.ok) {
          if (res.status === 429) throw new Error("RATE_LIMIT");
          const errorData = await res.json().catch(() => null);
          throw new Error(errorData?.detail || "The AI failed to construct the arena.");
        }
        
        const data = await res.json();
        setQuestions(data.questions);

        // --- Save questions to cache after fetching ---
        sessionStorage.setItem("flowstudy_current_arena", JSON.stringify(data.questions));
        // ----------------------------------------------

        setIsLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "An unknown error occurred.");
        setIsLoading(false);
      }
    };
    fetchQuestions();
    
  // Depend on the raw string, not the split array
  }, [moduleName, rawTopics, difficulty]); 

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
      const xpPerQuestion = Math.round(config.xpMax / questions.length);
      setEarnedXp(prev => prev + xpPerQuestion);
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
      
      // --- Clear the cache because the challenge is successfully completed ---
      sessionStorage.removeItem("flowstudy_current_arena");
      // -----------------------------------------------------------------------

      const today = new Date().toISOString().split('T')[0];
      const lastDate = localStorage.getItem("flowstudy_arena_date");
      const currentCount = lastDate === today ? parseInt(localStorage.getItem("flowstudy_arena_count") || "0") : 0;
      
      localStorage.setItem("flowstudy_arena_date", today);
      localStorage.setItem("flowstudy_arena_count", (currentCount + 1).toString());

      try {
        const token = localStorage.getItem("flowstudy_token");
        await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/xp`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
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
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text transition-colors duration-500 relative overflow-hidden">
        <div className="theme-effect-bg"></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-theme-primary/10 rounded-full blur-[100px] pointer-events-none z-0 animate-pulse"></div>
        <div className="relative flex items-center justify-center mb-8 z-10">
          <div className="absolute inset-0 rounded-full bg-theme-primary/20 blur-xl animate-ping"></div>
          <div className="w-20 h-20 border-[5px] border-theme-border border-t-theme-primary rounded-full animate-spin shadow-xp-glow"></div>
        </div>
        <h2 className="text-2xl font-extrabold tracking-[0.2em] text-theme-text z-10 drop-shadow-md">CONSTRUCTING ARENA</h2>
        <p className="text-theme-muted mt-2 font-medium tracking-wide z-10">Generating tailored questions for {moduleName}...</p>
      </div>
    );
  }

  // --- Early Return: Error State ---
  if (error) {
    const isLimit = error === "RATE_LIMIT" || error === "DAILY_LIMIT";
    const title = error === "DAILY_LIMIT" ? "Daily Limit Reached" : error === "RATE_LIMIT" ? "AI Systems Overloaded" : "Arena Construction Failed";
    const desc = error === "DAILY_LIMIT" ? "You have completed your 3 allowed Arena challenges for today. Rest and return tomorrow to continue your training." : error === "RATE_LIMIT" ? "The Gamified Engine has temporarily hit its rate limit due to high traffic. Please allow the circuits to cool down." : error;
    
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text p-6 transition-colors duration-500 relative">
        <div className="theme-effect-bg"></div>
        <div className={`glass-panel p-10 text-center max-w-md w-full z-10 animate-fade-in-up ${isLimit ? '!bg-amber-500/10 !border-amber-500/30' : '!bg-red-500/10 !border-red-500/30'}`}>
          <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 border ${isLimit ? 'bg-amber-500/20 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.4)]' : 'bg-red-500/20 border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.4)]'}`}>
            <svg className={`w-10 h-10 ${isLimit ? 'text-amber-500' : 'text-red-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-theme-text mb-3">{title}</h2>
          <p className={`${isLimit ? 'text-amber-400' : 'text-red-400'} mb-8 font-medium leading-relaxed drop-shadow-sm`}>{desc}</p>
          <button onClick={() => router.push('/dashboard')} className="w-full glass-panel hover:brightness-110 text-theme-text font-bold py-4 transition-all active:scale-95 shadow-sm">Return to Base</button>
        </div>
      </div>
    );
  }

  // --- Early Return: Finished State ---
  if (isFinished) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text relative overflow-hidden transition-colors duration-500">
        <div className="theme-effect-bg"></div>
        <div className="absolute inset-0 bg-theme-primary/10 animate-pulse z-0 mix-blend-overlay"></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-theme-primary/20 rounded-full blur-[150px] pointer-events-none z-0"></div>
        
        <div className="z-10 text-center animate-fade-in-up">
          <h1 className="text-6xl md:text-8xl font-extrabold tracking-[0.1em] text-transparent bg-clip-text bg-xp-gradient mb-6 scale-110 transition-transform duration-1000 drop-shadow-2xl">CLEARED</h1>
          <div className="glass-panel inline-flex items-center justify-center px-8 py-4 !rounded-full shadow-xp-glow">
            <span className="text-3xl font-bold text-theme-text drop-shadow-md">+{earnedXp} <span className="text-theme-primary">XP</span></span>
          </div>
          <p className="text-theme-muted mt-8 font-medium animate-pulse">Returning to Command Center...</p>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const progressPercent = ((currentIndex) / questions.length) * 100;

  return (
    <div className="min-h-screen bg-theme-main text-theme-text flex flex-col relative overflow-hidden transition-colors duration-500">
      <div className="theme-effect-bg"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-theme-primary/5 rounded-full blur-[150px] pointer-events-none -z-10"></div>

      {showExitWarning && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
          <div className="glass-panel p-8 max-w-sm w-full text-center animate-fade-in-up shadow-2xl">
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6 border border-red-500/40">
              <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <h3 className="text-xl font-bold text-theme-text mb-2">Abandon Challenge?</h3>
            <p className="text-sm text-theme-muted mb-8 leading-relaxed">Are you sure you want to leave the Arena? All current progress will be lost and no XP will be awarded.</p>
            <div className="flex gap-4">
              <button onClick={() => setShowExitWarning(false)} className="flex-1 py-3 glass-panel hover:brightness-110 text-theme-text font-bold transition-all active:scale-95">Stay</button>
              <button 
                onClick={() => {
                  // --- Clear cache on flee ---
                  sessionStorage.removeItem("flowstudy_current_arena");
                  router.push("/dashboard");
                }} 
                className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-colors active:scale-95"
              >
                Flee
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="w-full max-w-4xl mx-auto px-6 py-8 relative z-10 flex items-center justify-between gap-6">
        <button onClick={() => setShowExitWarning(true)} className="w-12 h-12 flex items-center justify-center rounded-full glass-panel hover:brightness-110 text-theme-muted hover:text-theme-text transition-all hover:scale-105 active:scale-95" aria-label="Exit Arena">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
        
        <div className="flex-1 h-4 glass-panel !rounded-full overflow-hidden shadow-inner !p-0">
          <div className="h-full bg-xp-gradient shadow-xp-glow transition-all duration-500 ease-out" style={{ width: `${progressPercent}%` }}></div>
        </div>
        
        <div className={`glass-panel px-6 py-2 !rounded-full font-mono text-2xl font-bold tabular-nums transition-colors duration-300 shadow-sm ${timeLeft <= 10 ? '!border-red-500/50 text-red-500 animate-pulse !bg-red-500/10' : 'text-theme-primary'}`}>
          0:{timeLeft.toString().padStart(2, '0')}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 max-w-4xl mx-auto w-full pb-20 relative z-10">
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-theme-text mb-12 text-center leading-tight drop-shadow-md">
          {currentQuestion.question}
        </h2>

        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-5">
          {currentQuestion.options.map((option: string) => {
            let btnStyle = "glass-panel hover:border-theme-primary/50 text-theme-text hover:brightness-110";
            if (selectedAnswer === option) {
              btnStyle = isCorrect 
                ? "glass-panel !bg-green-500/20 !border-green-500 text-green-500 !shadow-[0_0_20px_rgba(34,197,94,0.3)]" 
                : "glass-panel !bg-red-500/20 !border-red-500 text-red-500 !shadow-[0_0_20px_rgba(239,68,68,0.3)]";
            } else if (selectedAnswer && option === currentQuestion.correctAnswer) {
              btnStyle = "glass-panel !bg-green-500/10 !border-green-500/50 text-green-500"; 
            }

            return (
              <button key={option} onClick={() => handleSelect(option)} disabled={selectedAnswer !== null} className={`p-6 text-left font-semibold text-lg transition-all duration-300 ${btnStyle} ${selectedAnswer === null ? 'active:scale-[0.98]' : 'cursor-default'}`}>
                {option}
              </button>
            );
          })}
        </div>

        {selectedAnswer && (
          <div className="w-full mt-12 animate-fade-in-up max-w-2xl">
            <div className={`p-6 glass-panel !border-2 mb-8 ${isCorrect ? '!border-green-500/50 !bg-green-500/10' : '!border-red-500/50 !bg-red-500/10'}`}>
              <div className="flex items-start gap-4">
                <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5 ${isCorrect ? 'bg-green-500/20 text-green-500' : selectedAnswer === "TIMEOUT" ? 'bg-amber-500/20 text-amber-500' : 'bg-red-500/20 text-red-500'}`}>
                  {isCorrect ? <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg> : selectedAnswer === "TIMEOUT" ? <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> : <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>}
                </div>
                <p className="text-base text-theme-text leading-relaxed drop-shadow-sm">
                  <span className={`font-bold mr-2 tracking-wide uppercase ${isCorrect ? 'text-green-500' : selectedAnswer === "TIMEOUT" ? 'text-amber-500' : 'text-red-500'}`}>
                    {isCorrect ? "Spot on!" : selectedAnswer === "TIMEOUT" ? "Time's Up!" : "Not quite."}
                  </span>
                  {currentQuestion.explanation}
                </p>
              </div>
            </div>
            <button onClick={handleNext} className="w-full py-4 rounded-theme font-bold text-[var(--btn-text)] bg-theme-primary hover:opacity-90 transition-all shadow-xp-glow active:scale-[0.98] text-lg">
              {currentIndex + 1 < questions.length ? "Next Question" : "Complete Challenge"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ChallengeArena() {
  return (
    <Suspense fallback={
      <div className="h-screen flex flex-col items-center justify-center bg-theme-main text-theme-text">
        <div className="w-16 h-16 border-4 border-theme-border border-t-theme-primary rounded-full animate-spin"></div>
      </div>
    }>
      <ChallengeArenaContent />
    </Suspense>
  );
}