import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const SESSION_HINT_COOKIE = "flowstudy_session_hint";

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.get(SESSION_HINT_COOKIE)?.value === "1";
  if (hasSession) return NextResponse.next();

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set(
    "next",
    `${request.nextUrl.pathname}${request.nextUrl.search}`,
  );
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/assignments/:path*",
    "/challenge/:path*",
    "/dashboard/:path*",
    "/feedback/:path*",
    "/focus/:path*",
    "/onboarding/:path*",
    "/timetable/:path*",
  ],
};
