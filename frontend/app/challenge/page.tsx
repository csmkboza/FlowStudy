"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { trackEvent } from "../../lib/telemetry";
import { apiFetch } from "../../lib/api";
import AccessibleDialog from "../../components/AccessibleDialog";

type Question = {
  question_index: number;
  id: number;
  type: string;
  question: string;
  options: string[];
};

type AnswerReview = {
  selectedAnswer: string;
  isCorrect: boolean;
  correctAnswer: string;
  explanation: string;
};

type CachedArena = {
  requestKey: string;
  attemptId: string;
  questions: Question[];
  currentIndex: number;
  earnedXp: number;
  answerReview: AnswerReview | null;
};

const DIFFICULTY_SETTINGS = {
  easy: { timeLimit: 60, xpMax: 15 },
  medium: { timeLimit: 45, xpMax: 30 },
  hard: { timeLimit: 30, xpMax: 50 },
};

const ARENA_CACHE_KEY = "flowstudy_current_arena";

const readCachedArena = (requestKey: string): CachedArena | null => {
  const raw = sessionStorage.getItem(ARENA_CACHE_KEY);
  if (!raw) return null;

  try {
    const cached = JSON.parse(raw) as Partial<CachedArena>;

    if (
      cached.requestKey !== requestKey ||
      typeof cached.attemptId !== "string" ||
      !Array.isArray(cached.questions) ||
      typeof cached.currentIndex !== "number" ||
      typeof cached.earnedXp !== "number"
    ) {
      sessionStorage.removeItem(ARENA_CACHE_KEY);
      return null;
    }

    return cached as CachedArena;
  } catch {
    sessionStorage.removeItem(ARENA_CACHE_KEY);
    return null;
  }
};

const writeCachedArena = (arena: CachedArena) =>
  sessionStorage.setItem(ARENA_CACHE_KEY, JSON.stringify(arena));

function ChallengeArenaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const arenaRequestKey = searchParams.toString();
  const moduleName = searchParams.get("module") || "General Studies";
  const rawTopics = searchParams.get("topics");
  const requestedDifficulty = searchParams.get("diff") || "medium";
  const difficulty = (
    requestedDifficulty in DIFFICULTY_SETTINGS ? requestedDifficulty : "medium"
  ) as keyof typeof DIFFICULTY_SETTINGS;
  const config = DIFFICULTY_SETTINGS[difficulty];
  const [attemptId, setAttemptId] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [explanation, setExplanation] = useState("");
  const [timeLeft, setTimeLeft] = useState(config.timeLimit);
  const [showExitWarning, setShowExitWarning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submitAnswer = useCallback(async (answer: string, isTimeout = false) => {
    if (!attemptId || selectedAnswer !== null || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const response = await apiFetch(
        `/api/v1/challenge/${attemptId}/answers`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            question_index: currentIndex,
            answer,
            time_taken_seconds: isTimeout ? config.timeLimit : config.timeLimit - timeLeft,
          }),
        },
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.detail || "Your answer could not be submitted.");
      }

      const result = await response.json();
      const nextEarnedXp = result.challenge_completed
        ? result.total_xp_awarded
        : earnedXp + result.xp_for_answer;
      setSelectedAnswer(answer);
      setIsCorrect(result.is_correct);
      setCorrectAnswer(result.correct_answer);
      setExplanation(result.explanation);
      setEarnedXp(nextEarnedXp);
      writeCachedArena({
        requestKey: arenaRequestKey,
        attemptId,
        questions,
        currentIndex,
        earnedXp: nextEarnedXp,
        answerReview: {
          selectedAnswer: answer,
          isCorrect: result.is_correct,
          correctAnswer: result.correct_answer,
          explanation: result.explanation,
        },
      });

      trackEvent("question_answered", {
        module: moduleName,
        difficulty,
        is_correct: result.is_correct,
        time_taken_sec: isTimeout ? config.timeLimit : config.timeLimit - timeLeft,
        is_timeout: isTimeout,
      });
    } catch (err) {
      setSelectedAnswer(null);
      setError(err instanceof Error ? err.message : "Your answer could not be submitted.");
    } finally {
      setIsSubmitting(false);
    }
  }, [arenaRequestKey, attemptId, config.timeLimit, currentIndex, difficulty, earnedXp, isSubmitting, moduleName, questions, selectedAnswer, timeLeft]);

  useEffect(() => {
    const fetchQuestions = async () => {
      setIsLoading(true);
      setError("");
      setIsFinished(false);
      setAttemptId("");
      setQuestions([]);
      setCurrentIndex(0);
      setSelectedAnswer(null);
      setIsCorrect(null);
      setEarnedXp(0);
      setCorrectAnswer("");
      setExplanation("");
      setTimeLeft(config.timeLimit);
      setShowExitWarning(false);
      setIsSubmitting(false);

      try {
        const requestedTopics = rawTopics
          ?.split(",")
          .map((topic) => topic.trim())
          .filter(Boolean);
        const topicsArray = requestedTopics?.length ? requestedTopics : ["Core Concepts"];

        const cachedArena = readCachedArena(arenaRequestKey);
        if (cachedArena) {
          setAttemptId(cachedArena.attemptId);
          setQuestions(cachedArena.questions);
          setCurrentIndex(cachedArena.currentIndex);
          setEarnedXp(cachedArena.earnedXp);
          if (cachedArena.answerReview) {
            setSelectedAnswer(cachedArena.answerReview.selectedAnswer);
            setIsCorrect(cachedArena.answerReview.isCorrect);
            setCorrectAnswer(cachedArena.answerReview.correctAnswer);
            setExplanation(cachedArena.answerReview.explanation);
          }
          setIsLoading(false);
          return;
        }

        const res = await apiFetch("/api/v1/challenge/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            module_name: moduleName,
            topics: topicsArray,
            question_count: 5,
            difficulty,
          })
        });

        if (!res.ok) {
          const errorData = await res.json().catch(() => null);
          if (res.status === 429 && errorData?.detail === "DAILY_LIMIT") {
            throw new Error("DAILY_LIMIT");
          }
          if (res.status === 429) throw new Error("RATE_LIMIT");
          throw new Error(errorData?.detail || "The AI failed to construct the arena.");
        }

        const data = await res.json();
        setAttemptId(data.attempt_id);
        setQuestions(data.questions);
        writeCachedArena({
          requestKey: arenaRequestKey,
          attemptId: data.attempt_id,
          questions: data.questions,
          currentIndex: 0,
          earnedXp: 0,
          answerReview: null,
        });

        setIsLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "An unknown error occurred.");
        setIsLoading(false);
      }
    };
    fetchQuestions();

  }, [
    arenaRequestKey,
    config.timeLimit,
    difficulty,
    moduleName,
    rawTopics,
  ]);

  useEffect(() => {
    if (isLoading || error || isFinished || selectedAnswer || isSubmitting) return;

    if (timeLeft <= 0) {
      const timeoutSubmission = window.setTimeout(() => {
        void submitAnswer("TIMEOUT", true);
      }, 0);
      return () => window.clearTimeout(timeoutSubmission);
    }

    const timer = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [timeLeft, isLoading, error, isFinished, selectedAnswer, isSubmitting, submitAnswer]);

  useEffect(() => {
    if (!isFinished) return;

    const redirectTimer = window.setTimeout(() => {
      router.replace("/dashboard");
    }, 3500);

    return () => window.clearTimeout(redirectTimer);
  }, [isFinished, router]);

  const handleSelect = (option: string) => void submitAnswer(option);

  const handleNext = () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex(prev => prev + 1);
      setSelectedAnswer(null);
      setIsCorrect(null);
      setCorrectAnswer("");
      setExplanation("");
      setTimeLeft(config.timeLimit);
      writeCachedArena({
        requestKey: arenaRequestKey,
        attemptId,
        questions,
        currentIndex: currentIndex + 1,
        earnedXp,
        answerReview: null,
      });
    } else {
      setIsFinished(true);
      sessionStorage.removeItem(ARENA_CACHE_KEY);

      const finalScorePercentage = Math.round((earnedXp / config.xpMax) * 100);
      trackEvent("challenge_completed", {
        module: moduleName,
        difficulty: difficulty,
        total_xp_earned: earnedXp,
        score_percentage: finalScorePercentage
      });
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-theme-main text-theme-text transition-colors duration-500 relative overflow-x-hidden" role="status" aria-live="polite">
        <div className="theme-effect-bg"></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-theme-primary/10 rounded-full blur-[100px] pointer-events-none z-0 animate-pulse"></div>
        <div className="relative flex items-center justify-center mb-8 z-10">
          <div className="absolute inset-0 rounded-full bg-theme-primary/20 blur-xl animate-ping"></div>
          <div className="w-20 h-20 border-[5px] border-theme-border border-t-theme-primary rounded-full animate-spin shadow-xp-glow"></div>
        </div>
        <h1 className="text-2xl font-extrabold tracking-[0.2em] text-theme-text z-10 drop-shadow-md">Constructing Arena</h1>
        <p className="text-theme-muted mt-2 font-medium tracking-wide z-10">Generating tailored questions for {moduleName}...</p>
      </div>
    );
  }

  if (error) {
    const isLimit = error === "RATE_LIMIT" || error === "DAILY_LIMIT";
    const title = error === "DAILY_LIMIT" ? "Daily Limit Reached" : error === "RATE_LIMIT" ? "AI Systems Overloaded" : "Arena Construction Failed";
    const desc = error === "DAILY_LIMIT" ? "You have completed your 3 allowed Arena challenges for today. Rest and return tomorrow to continue your training." : error === "RATE_LIMIT" ? "The Gamified Engine has temporarily hit its rate limit due to high traffic. Please allow the circuits to cool down." : error;

    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-theme-main text-theme-text p-6 transition-colors duration-500 relative overflow-x-hidden">
        <div className="theme-effect-bg"></div>
        <div role="alert" className={`glass-panel p-10 text-center max-w-md w-full z-10 animate-fade-in-up ${isLimit ? '!bg-amber-500/10 !border-amber-500/30' : '!bg-red-500/10 !border-red-500/30'}`}>
          <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 border ${isLimit ? 'bg-amber-500/20 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.4)]' : 'bg-red-500/20 border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.4)]'}`}>
            <svg className={`w-10 h-10 ${isLimit ? 'text-amber-500' : 'text-red-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-theme-text mb-3">{title}</h1>
          <p className={`${isLimit ? 'text-amber-400' : 'text-red-400'} mb-8 font-medium leading-relaxed drop-shadow-sm`}>{desc}</p>
          <button type="button" onClick={() => router.push('/dashboard')} className="w-full glass-panel hover:brightness-110 text-theme-text font-bold py-4 transition-all active:scale-95 shadow-sm">Return to Base</button>
        </div>
      </div>
    );
  }

  if (isFinished) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-theme-main text-theme-text relative overflow-x-hidden transition-colors duration-500">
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
    <div className="min-h-dvh bg-theme-main text-theme-text flex flex-col relative overflow-x-hidden transition-colors duration-500">
      <div className="theme-effect-bg"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-theme-primary/5 rounded-full blur-[150px] pointer-events-none -z-10"></div>

      {showExitWarning && (
        <AccessibleDialog
          labelledBy="exit-challenge-title"
          describedBy="exit-challenge-description"
          onClose={() => setShowExitWarning(false)}
          overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4"
          className="glass-panel p-8 max-w-sm w-full text-center animate-fade-in-up shadow-2xl"
        >
          <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6 border border-red-500/40">
            <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          </div>
          <h2 id="exit-challenge-title" className="text-xl font-bold text-theme-text mb-2">Abandon Challenge?</h2>
          <p id="exit-challenge-description" className="text-sm text-theme-muted mb-8 leading-relaxed">Are you sure you want to leave the Arena? All current progress will be lost and no XP will be awarded.</p>
          <div className="flex gap-4">
            <button type="button" onClick={() => setShowExitWarning(false)} className="flex-1 py-3 glass-panel hover:brightness-110 text-theme-text font-bold transition-all active:scale-95">Stay</button>
            <button
              type="button"
              onClick={() => {
                // --- Clear cache on flee ---
                sessionStorage.removeItem(ARENA_CACHE_KEY);
                router.push("/dashboard");
              }}
              className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-colors active:scale-95"
            >
              Flee
            </button>
          </div>
        </AccessibleDialog>
      )}

      <div className="w-full max-w-4xl mx-auto px-6 py-8 relative z-10 flex items-center justify-between gap-6">
        <button type="button" onClick={() => setShowExitWarning(true)} className="w-12 h-12 flex items-center justify-center rounded-full glass-panel hover:brightness-110 text-theme-muted hover:text-theme-text transition-all hover:scale-105 active:scale-95" aria-label="Exit Arena">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
        </button>

        <div className="flex-1 h-4 glass-panel !rounded-full overflow-hidden shadow-inner !p-0" role="progressbar" aria-label="Challenge progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPercent)}>
          <div className="h-full bg-xp-gradient shadow-xp-glow transition-all duration-500 ease-out" style={{ width: `${progressPercent}%` }}></div>
        </div>

        <div aria-label={`${timeLeft} seconds remaining`} className={`glass-panel px-6 py-2 !rounded-full font-mono text-2xl font-bold tabular-nums transition-colors duration-300 shadow-sm ${timeLeft <= 10 ? '!border-red-500/50 text-red-500 animate-pulse !bg-red-500/10' : 'text-theme-primary'}`}>
          0:{timeLeft.toString().padStart(2, '0')}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 max-w-4xl mx-auto w-full pb-20 relative z-10">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-theme-text mb-12 text-center leading-tight drop-shadow-md">
          {currentQuestion.question}
        </h1>

        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-5">
          {currentQuestion.options.map((option: string) => {
            let btnStyle = "glass-panel hover:border-theme-primary/50 text-theme-text hover:brightness-110";
            if (selectedAnswer === option) {
              btnStyle = isCorrect
                ? "glass-panel !bg-green-500/20 !border-green-500 text-green-500 !shadow-[0_0_20px_rgba(34,197,94,0.3)]"
                : "glass-panel !bg-red-500/20 !border-red-500 text-red-500 !shadow-[0_0_20px_rgba(239,68,68,0.3)]";
            } else if (selectedAnswer && option === correctAnswer) {
              btnStyle = "glass-panel !bg-green-500/10 !border-green-500/50 text-green-500";
            }

            return (
              <button type="button" key={option} onClick={() => handleSelect(option)} disabled={selectedAnswer !== null || isSubmitting} className={`p-6 text-left font-semibold text-lg transition-all duration-300 ${btnStyle} ${selectedAnswer === null && !isSubmitting ? 'active:scale-[0.98]' : 'cursor-default'}`}>
                {option}
              </button>
            );
          })}
        </div>

        {selectedAnswer && (
          <div className="w-full mt-12 animate-fade-in-up max-w-2xl">
            <div role="status" aria-live="polite" className={`p-6 glass-panel !border-2 mb-8 ${isCorrect ? '!border-green-500/50 !bg-green-500/10' : '!border-red-500/50 !bg-red-500/10'}`}>
              <div className="flex items-start gap-4">
                <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5 ${isCorrect ? 'bg-green-500/20 text-green-500' : selectedAnswer === "TIMEOUT" ? 'bg-amber-500/20 text-amber-500' : 'bg-red-500/20 text-red-500'}`}>
                  {isCorrect ? <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg> : selectedAnswer === "TIMEOUT" ? <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> : <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>}
                </div>
                <p className="text-base text-theme-text leading-relaxed drop-shadow-sm">
                  <span className={`font-bold mr-2 tracking-wide uppercase ${isCorrect ? 'text-green-500' : selectedAnswer === "TIMEOUT" ? 'text-amber-500' : 'text-red-500'}`}>
                    {isCorrect ? "Spot on!" : selectedAnswer === "TIMEOUT" ? "Time's Up!" : "Not quite."}
                  </span>
                  {explanation}
                </p>
              </div>
            </div>
            <button type="button" onClick={handleNext} className="w-full py-4 rounded-theme font-bold text-[var(--btn-text)] bg-theme-primary hover:opacity-90 transition-all shadow-xp-glow active:scale-[0.98] text-lg">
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
      <div className="min-h-dvh flex flex-col items-center justify-center bg-theme-main text-theme-text" role="status" aria-label="Loading challenge">
        <div className="w-16 h-16 border-4 border-theme-border border-t-theme-primary rounded-full animate-spin"></div>
      </div>
    }>
      <ChallengeArenaContent />
    </Suspense>
  );
}
