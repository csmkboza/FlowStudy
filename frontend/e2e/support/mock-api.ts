import type { Page, Request } from "@playwright/test";

export const API_ORIGIN = "https://api.flowstudy.test";

export const STUDENT = {
  id: 1,
  name: "Flow Student",
  email: "student@ljmu.ac.uk",
  is_active: true,
  level: 2,
  xp: 40,
  theme: "default",
  course: "BSc Computer Science",
  university_name: "Liverpool John Moores University",
};

export const DASHBOARD = {
  user_name: STUDENT.name,
  user_email: STUDENT.email,
  university_name: STUDENT.university_name,
  triage_prompt: null,
  active_assignments: 0,
  completed_assignments: 0,
  canvas_linked: false,
  timetable_linked: false,
  calendar_events: [],
  upcoming_deadlines: [],
  ui_settings: {
    lms_name: "Canvas",
    timetable_placeholder: "Timetable ICS URL",
    lms_placeholder: "Canvas ICS URL",
  },
  health_stats: {
    focus_stamina: 0,
    weak_topics: [],
    task_velocity: "Calibrating",
    current_streak: 0,
    active_days_this_week: 0,
  },
};

export type ApiCall = {
  body: unknown;
  method: string;
  path: string;
};

export type MockResponse = {
  body?: unknown;
  status?: number;
};

type ApiOverride = (
  call: ApiCall,
  request: Request,
) => MockResponse | null | Promise<MockResponse | null>;

const corsHeaders = {
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "content-type,x-client-has-triage",
  "access-control-allow-methods": "DELETE,GET,PATCH,POST,PUT,OPTIONS",
  "access-control-allow-origin": "http://127.0.0.1:3100",
  vary: "Origin",
};

function parseBody(request: Request): unknown {
  const rawBody = request.postData();
  if (!rawBody) return null;
  if (request.headers()["content-type"]?.includes("application/json")) {
    return JSON.parse(rawBody) as unknown;
  }
  return rawBody;
}

export async function installMockApi(
  page: Page,
  options: { authenticated?: boolean; override?: ApiOverride } = {},
) {
  const calls: ApiCall[] = [];
  const unhandled: ApiCall[] = [];

  await page.route(`${API_ORIGIN}/**`, async (route, request) => {
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }

    const call: ApiCall = {
      body: parseBody(request),
      method: request.method(),
      path: new URL(request.url()).pathname,
    };
    calls.push(call);

    const overridden = await options.override?.(call, request);
    if (overridden) {
      await fulfillJson(route, overridden);
      return;
    }

    const response = defaultResponse(call, options.authenticated ?? false);
    if (!response) {
      unhandled.push(call);
      await fulfillJson(route, { status: 404, body: { detail: "Unhandled mock request" } });
      return;
    }
    await fulfillJson(route, response);
  });

  return { calls, unhandled };
}

function defaultResponse(call: ApiCall, authenticated: boolean): MockResponse | null {
  if (call.path === "/api/v1/auth/session" && call.method === "GET") {
    return authenticated
      ? { status: 200, body: STUDENT }
      : { status: 401, body: { detail: "Not authenticated" } };
  }
  if (call.path === "/api/v1/auth/refresh" && call.method === "POST") {
    return { status: 401, body: { detail: "No refresh session" } };
  }
  if (call.path === "/api/v1/auth/logout" && call.method === "POST") {
    return { status: 204 };
  }
  if (call.path === "/api/v1/users/me" && call.method === "GET") {
    return { status: 200, body: STUDENT };
  }
  if (call.path === "/api/v1/users/universities" && call.method === "GET") {
    return {
      status: 200,
      body: [{ id: "ljmu", name: STUDENT.university_name }],
    };
  }
  if (call.path === "/api/v1/dashboard/" && call.method === "GET") {
    return { status: 200, body: DASHBOARD };
  }
  if (call.path === "/api/v1/dashboard/chat/history" && call.method === "GET") {
    return { status: 200, body: [] };
  }
  if (call.path === "/api/v1/telemetry/batch" && call.method === "POST") {
    return { status: 202, body: { accepted: true } };
  }
  return null;
}

async function fulfillJson(
  route: Parameters<Parameters<Page["route"]>[1]>[0],
  response: MockResponse,
) {
  const status = response.status ?? 200;
  await route.fulfill({
    status,
    headers: status === 204
      ? corsHeaders
      : { ...corsHeaders, "content-type": "application/json" },
    body: status === 204 ? undefined : JSON.stringify(response.body ?? {}),
  });
}

export async function addSessionHint(page: Page) {
  await page.context().addCookies([
    {
      name: "flowstudy_session_hint",
      value: "1",
      domain: "127.0.0.1",
      path: "/",
      sameSite: "Lax",
    },
  ]);
}
