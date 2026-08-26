"use client";

import { useEffect } from "react";
import Link from "next/link";
import PageStatus from "../components/PageStatus";

export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled FlowStudy route error", error);
  }, [error]);

  return (
    <PageStatus
      variant="error"
      title="Something interrupted the flow"
      message="The page could not be displayed. Try loading it again, or return home."
      fillViewport
      action={
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <button type="button" onClick={() => unstable_retry()} className="px-5 py-3 bg-theme-primary text-[var(--btn-text)] font-bold rounded-xl shadow-xp-glow hover:opacity-90 transition-all">
            Try again
          </button>
          <Link href="/" className="px-5 py-3 glass-panel text-theme-text font-bold !rounded-xl hover:brightness-110 transition-all">
            Return home
          </Link>
        </div>
      }
    />
  );
}
