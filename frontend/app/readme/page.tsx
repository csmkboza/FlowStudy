"use client";

import { useEffect, useRef } from "react";
import Navbar from "../../components/Navbar";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Documentation',
  description: 'Read the documentation and technical details behind the FlowStudy gamified engine.',
};

const README_CONTENT = `
# FlowStudy

FlowStudy is a gamified academic command center for UK university students. It brings assignments, timetable events, AI study guidance, and short knowledge challenges into one focused workspace.

The repository is built on a resilient, decoupled architecture designed for edge deployment. The frontend is hosted on Vercel, securely communicating with a containerized FastAPI backend on Railway, backed by a serverless PostgreSQL database on Neon.

## What the app does

- **Dashboard:** Loads live assignments and timetable events, shows active and completed workload, and presents a daily AI briefing.
- **AI Assistant:** Uses the user's profile, assignments, and timetable as context. It can return guidance and request Kanban status changes through a structured tool call.
- **Assignments Kanban:** Displays LMS assignments in To Do, In Progress, and Completed columns. Cards can be dragged between columns.
- **Master Timetable:** Parses an ICS feed into a weekday calendar with lecture, lab, and seminar styling, week navigation, and a current-time indicator.
- **Challenge Arena:** Generates five multiple-choice questions for a selected module, topic, difficulty, course, and user level. Correct answers award XP. Rank titles progress through **Novice**, **Scholar**, **Architect**, **Grandmaster**, and **Void Walker**.
- **Onboarding and Settings:** Stores the university, degree/course, Canvas ICS URL, timetable ICS URL, and theme.
- **Account Flows:** Supports university-email registration with OTP verification, password login, password reset, profile edits, and OTP-protected account deletion.
- **Appearance:** Includes four persisted themes: Glassmorphism, Arctic Frost, Midnight Blossom, and Cyber Terminal.

## Architecture

\`\`\`text
flowstudy.co.uk (Next.js Edge / Vercel)
                    |
                    | Secure HTTPS API Calls (JWT)
                    v
api.flowstudy.co.uk (FastAPI / Railway)
          |                 |                 |
     Neon (PostgreSQL)  ICS feeds    Google Gemini
\`\`\`

### Frontend

- \`frontend/app/\` contains the App Router pages for landing, authentication, onboarding, dashboard, assignments, timetable, challenge, about, and in-app documentation.
- \`frontend/components/Navbar.tsx\` provides route navigation, authentication-aware actions, theme selection, and sign out.
- \`frontend/lib/constants.tsx\` contains landing-page feature metadata and theme definitions.
- \`react-markdown\` with \`remark-gfm\` renders the technical guide at \`/readme\`.

### Backend

- \`backend/app/main.py\` creates the FastAPI application, database tables, CORS policy, and \`/api/v1\` router.
- \`backend/app/api/v1/endpoints/\` contains authentication, user, dashboard, assignment, and challenge routes.
- \`backend/app/services/ics_parser.py\` fetches and normalizes ICS feeds for assignments and timetable events.
- \`backend/app/services/ai_service.py\` calls Gemini for daily briefings, chat responses, and arena questions.
- \`backend/app/models/\` and \`backend/app/schemas/\` define persistence models and API contracts.

## Main API surface

All protected routes use an \`Authorization\` header containing the issued JWT.

| Area | Routes |
| --- | --- |
| Authentication | \`POST /api/v1/auth/login\`, \`/register\`, \`/verify-registration\`, \`/forgot-password\`, \`/reset-password\` |
| User profile | \`GET /api/v1/users/me\`, \`GET /api/v1/users/universities\`, profile, university, theme/course, ICS-link, XP endpoints |
| Dashboard | \`GET /api/v1/dashboard/\`, \`/dashboard\`, \`/dashboard/assignments/live\`, \`/dashboard/timetable/live\` |
| Assistant | \`POST /api/v1/dashboard/chat/\`, \`GET /api/v1/dashboard/chat/history\` |
| Assignments | CRUD under \`/api/v1/assignments/\`, plus \`/api/v1/assignments/sync-canvas\` |
| Challenge | \`POST /api/v1/challenge/generate\` |

## Local development

### Prerequisites

- Node.js and npm
- Python 3.12 or newer
- A PostgreSQL database reachable through the backend configuration
- A Gemini API key for AI features
- An email provider configuration for OTP flows

### Backend

\`\`\`powershell
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
\`\`\`

Set the backend environment values before starting it. At minimum, configure the database connection, \`GEMINI_API_KEY\`, JWT secret, and email settings. Do not commit \`.env\` files or credentials.

### Frontend

\`\`\`powershell
cd frontend
npm install
npm run dev
\`\`\`

Open [http://localhost:3000](http://localhost:3000). The production commands are \`npm run build\` followed by \`npm run start\`; \`npm run lint\` runs the configured ESLint checks.

## Data and caching notes

- Dashboard, assignment, and timetable pages use local storage for a fast cached first render, then request fresh data from the API.
- The dashboard uses session storage to avoid repeatedly requesting the daily AI briefing in the same browser session.
- The Challenge Arena limits the browser to three arena runs per day and the chat endpoint is limited to ten requests per minute by the backend.
- ICS feeds are fetched on demand and are not a replacement for the university's source system.

## Security and production readiness

- Passwords are hashed with bcrypt and login returns a JWT bearer token.
- Registration, password reset, profile changes, and account deletion use six-digit email OTPs where applicable.
- User-owned records are filtered by the authenticated user on backend queries.
- In production, secrets are injected via Vercel and Railway environment variables. CORS is strictly restricted to the \`flowstudy.co.uk\` origin, and the API is served securely over HTTPS via the \`api.flowstudy.co.uk\` subdomain.

## Project status

FlowStudy is an actively developed beta. The \`/about\` page describes the product vision, while \`/readme\` exposes the same technical overview inside the application.
`;

export default function ReadmePage() {
  const blobRef = useRef<HTMLDivElement | null>(null);
  const targetPos = useRef({ x: 0, y: 0 });
  const currentPos = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const onMove = (ev: MouseEvent) => {
      targetPos.current.x = ev.clientX;
      targetPos.current.y = ev.clientY;
      if (blobRef.current) blobRef.current.style.opacity = '0.35';
    };

    window.addEventListener("mousemove", onMove);
    const lerp = (a: number, b: number, n: number) => (1 - n) * a + n * b;

    const animate = () => {
      const cur = currentPos.current;
      const tgt = targetPos.current;
      
      cur.x = lerp(cur.x, tgt.x, 0.14);
      cur.y = lerp(cur.y, tgt.y, 0.14);

      const el = blobRef.current;
      if (el) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const x = cur.x - w / 2;
        const y = cur.y - h / 2;
        el.style.transform = `translate3d(${x}px,${y}px, 0)`;
      }

      rafRef.current = requestAnimationFrame(animate);
    };

    rafRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("mousemove", onMove);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="h-screen overflow-y-auto custom-scrollbar bg-theme-main text-theme-text font-sans relative transition-colors duration-500">
      
      {/* Dynamic Cursor Glow */}
      <div
        ref={blobRef}
        className="pointer-events-none fixed z-30 hidden md:block"
        aria-hidden="true"
        style={{
          width: 640,
          height: 320,
          borderRadius: '50%',
          background: 'radial-gradient(ellipse at center, var(--primary-color) 0%, transparent 60%)',
          filter: 'blur(80px)',
          transform: 'translate3d(-9999px,-9999px,0)',
          opacity: 0,
          transition: 'opacity 300ms ease',
          willChange: 'transform',
        }}
      />

      {/* Background Ambience */}
      <div className="theme-effect-bg"></div>
      <div className="absolute top-0 right-1/4 w-[600px] h-[600px] bg-theme-primary/10 rounded-full blur-[150px] pointer-events-none z-0 transition-colors duration-500"></div>

      {/* Global Navbar */}
      <Navbar />

      {/* Markdown Content Container */}
      <main className="max-w-4xl mx-auto px-6 pt-12 pb-32 relative z-20 animate-fade-in-up">
        <div className="glass-panel p-8 md:p-12 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-xp-gradient"></div>
          
          <article className="prose prose-invert prose-theme max-w-none
            prose-headings:text-theme-text prose-headings:font-extrabold 
            prose-h1:text-4xl prose-h1:mb-8 prose-h1:tracking-tight
            prose-h2:text-2xl prose-h2:mt-10 prose-h2:mb-4 prose-h2:text-theme-primary
            prose-h3:text-xl prose-h3:text-theme-text
            prose-p:text-theme-muted prose-p:leading-relaxed
            prose-a:text-theme-primary hover:prose-a:text-theme-text prose-a:transition-colors
            prose-strong:text-theme-text
            prose-ul:text-theme-muted prose-ul:my-6
            prose-li:my-2
          prose-code:text-theme-primary prose-code:bg-theme-primary/10 prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded
          prose-pre:bg-black/30 prose-pre:border prose-pre:border-theme-border prose-pre:rounded-xl
          prose-table:text-theme-muted prose-th:text-theme-text prose-th:bg-theme-primary/10
          prose-td:border-theme-border prose-th:border-theme-border
          prose-hr:border-theme-border prose-hr:my-8
          prose-blockquote:border-l-theme-primary prose-blockquote:bg-theme-primary/5 prose-blockquote:py-1 prose-blockquote:px-4 prose-blockquote:rounded-r-lg prose-blockquote:text-theme-text prose-blockquote:font-medium prose-blockquote:not-italic"
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {README_CONTENT}
            </ReactMarkdown>
          </article>
        </div>
      </main>
    </div>
  );
}