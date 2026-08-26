import type { ReactNode } from "react";

type PageStatusProps = {
  variant: "loading" | "error" | "empty";
  title: string;
  message: string;
  action?: ReactNode;
  fillViewport?: boolean;
  headingLevel?: "h1" | "h2";
};

export default function PageStatus({
  variant,
  title,
  message,
  action,
  fillViewport = false,
  headingLevel = "h1",
}: PageStatusProps) {
  const Heading = headingLevel;
  const isLoading = variant === "loading";
  const isError = variant === "error";

  return (
    <section
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      aria-busy={isLoading || undefined}
      className={`${fillViewport ? "min-h-dvh" : "min-h-64 flex-1"} bg-theme-main text-theme-text flex items-center justify-center p-6 relative overflow-x-hidden`}
    >
      <div className={`max-w-md w-full glass-panel p-8 text-center relative z-10 ${isError ? "!bg-red-500/10 !border-red-500/30" : ""}`}>
        {isLoading ? (
          <div className="relative flex items-center justify-center mx-auto mb-6" aria-hidden="true">
            <div className="absolute w-16 h-16 rounded-full bg-theme-primary/20 blur-2xl animate-pulse"></div>
            <div className="w-14 h-14 rounded-full border-4 border-theme-primary/25 border-t-theme-primary animate-spin shadow-xp-glow"></div>
          </div>
        ) : (
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-6 border ${isError ? "bg-red-500/20 border-red-500/40 text-red-400" : "bg-theme-primary/10 border-theme-primary/30 text-theme-primary"}`} aria-hidden="true">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isError ? "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" : "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h6m-6 4h6"} />
            </svg>
          </div>
        )}
        <Heading className="text-2xl font-bold text-theme-text mb-3">{title}</Heading>
        <p className={`text-sm font-medium leading-relaxed ${isError ? "text-red-300" : "text-theme-muted"}`}>{message}</p>
        {action && <div className="mt-7">{action}</div>}
      </div>
    </section>
  );
}
