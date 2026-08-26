const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";
const AUTH_EVENT = "flowstudy:auth-changed";
const SESSION_HINT_COOKIE = "flowstudy_session_hint";

type AuthState = "authenticated" | "unauthenticated";

type ApiFetchOptions = {
  retryAuth?: boolean;
  redirectOnUnauthorized?: boolean;
};

let refreshPromise: Promise<boolean> | null = null;

const PRIVATE_LOCAL_STORAGE_KEYS = [
  "flowstudy_token",
  "token",
  "access_token",
  "flowstudy_user",
  "flowstudy_dashboard",
  "flowstudy_tasks",
  "flowstudy_timetable",
  "flowstudy_canvas_ics_url",
  "flowstudy_timetable_ics_url",
  "flowstudy_last_triage_date",
  "flowstudy_focus_session_id",
  "flowstudy_focus_endTime",
  "flowstudy_focus_timeLeft",
];

const PRIVATE_SESSION_STORAGE_KEYS = [
  "flowstudy_current_arena",
  "flowstudy_triage_done",
];

function apiUrl(input: string): string {
  if (/^https?:\/\//i.test(input)) return input;
  return `${API_BASE_URL}${input}`;
}

export function clearPrivateBrowserData(): void {
  if (typeof window === "undefined") return;
  PRIVATE_LOCAL_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  PRIVATE_SESSION_STORAGE_KEYS.forEach((key) => sessionStorage.removeItem(key));
}

export function clearLegacyBearerTokens(): void {
  if (typeof window === "undefined") return;
  ["flowstudy_token", "token", "access_token"].forEach((key) =>
    localStorage.removeItem(key),
  );
}

export function setSessionHint(authenticated: boolean): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = authenticated
    ? `${SESSION_HINT_COOKIE}=1; Path=/; Max-Age=604800; SameSite=Lax${secure}`
    : `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

export function notifyAuthChanged(state: AuthState): void {
  if (typeof window === "undefined") return;
  setSessionHint(state === "authenticated");
  window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: state }));
}

export function subscribeToAuthChanges(
  listener: (state: AuthState) => void,
): () => void {
  const handleEvent = (event: Event) => {
    const state = (event as CustomEvent<AuthState>).detail;
    if (state === "authenticated" || state === "unauthenticated") {
      listener(state);
    }
  };
  window.addEventListener(AUTH_EVENT, handleEvent);
  return () => window.removeEventListener(AUTH_EVENT, handleEvent);
}

async function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(apiUrl("/api/v1/auth/refresh"), {
      method: "POST",
      credentials: "include",
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

function redirectToLogin(): void {
  clearPrivateBrowserData();
  notifyAuthChanged("unauthenticated");
  if (typeof window === "undefined" || window.location.pathname === "/login") {
    return;
  }
  const next = `${window.location.pathname}${window.location.search}`;
  window.location.replace(`/login?next=${encodeURIComponent(next)}`);
}

export async function apiFetch(
  input: string,
  init: RequestInit = {},
  options: ApiFetchOptions = {},
): Promise<Response> {
  const { retryAuth = true, redirectOnUnauthorized = true } = options;
  const requestInit: RequestInit = { ...init, credentials: "include" };
  let response = await fetch(apiUrl(input), requestInit);

  if (response.status === 401 && retryAuth) {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await fetch(apiUrl(input), requestInit);
    }
  }

  if (response.status === 401 && redirectOnUnauthorized) {
    redirectToLogin();
  }
  return response;
}

export async function logout(destination?: string): Promise<void> {
  try {
    await apiFetch(
      "/api/v1/auth/logout",
      { method: "POST" },
      { retryAuth: false, redirectOnUnauthorized: false },
    );
  } finally {
    clearPrivateBrowserData();
    if (destination && typeof window !== "undefined") {
      setSessionHint(false);
      window.location.replace(destination);
    } else {
      notifyAuthChanged("unauthenticated");
    }
  }
}
