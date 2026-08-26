"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "../lib/AuthContext";
import PageStatus from "./PageStatus";

const PROTECTED_PATHS = [
  "/assignments",
  "/challenge",
  "/dashboard",
  "/focus",
  "/feedback",
  "/onboarding",
  "/timetable",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export default function AuthBoundary({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useAuth();
  const isProtected = isProtectedPath(pathname);

  useEffect(() => {
    if (isProtected && status === "unauthenticated") {
      const next = `${pathname}${window.location.search}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
    }
  }, [isProtected, pathname, router, status]);

  if (!isProtected || status === "authenticated") return children;

  return (
    <PageStatus
      variant="loading"
      title="Checking your session"
      message="Validating secure access before showing private workspace data…"
      fillViewport
    />
  );
}
