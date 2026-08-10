"use client";

import { useEffect, useRef } from "react";
import Navbar from "../../components/Navbar";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const README_CONTENT = `
# FlowStudy Command Center

FlowStudy is a gamified academic command center for UK university students. It combines deadlines, timetable events, AI guidance, and knowledge challenges in one focused workspace.

> This guide describes the current local implementation. It is intentionally practical: use it to understand the product, follow the data flow, and run the project.

---

## Product surface

### Command Center

The dashboard fetches live assignments and timetable events, counts active and completed work, highlights upcoming deadlines, and presents a daily AI briefing. It also hosts the FlowStudy assistant, which can use current workload and schedule context to suggest next actions.

### Assignments Kanban

The assignments view normalizes the connected Canvas ICS feed into draggable cards:

- **To Do** for newly discovered work
- **In Progress** for active work
- **Completed** for finished work

Moving a card sends its new status to the API. The page also keeps a local cache so a previous view can appear while a fresh sync is loading.

### Master Timetable

The timetable view parses an ICS calendar into a Monday-to-Friday schedule. Events include a title, date, time range, location, professor placeholder, and inferred type such as Lecture, Lab, or Seminar. The view supports week navigation, a Today action, event details, and a current-time line.

### Challenge Arena and progression

The Arena asks the backend to generate five multiple-choice questions for a module and topic list. Difficulty controls the per-question timer and XP ceiling:

| Difficulty | Timer | Maximum XP |
| --- | ---: | ---: |
| Easy | 60 seconds | 15 |
| Medium | 45 seconds | 30 |
| Hard | 30 seconds | 50 |

Successful runs update the user's XP. The backend promotes users when their accumulated XP reaches the current level threshold. Rank titles are **Novice**, **Scholar**, **Architect**, **Grandmaster**, and **Void Walker**.

### Onboarding and appearance

After registration, onboarding stores a university, degree level, and normalized course. Users can then connect a Canvas assignment ICS URL and a university timetable ICS URL from settings. Themes are stored locally for instant feedback and persisted for authenticated users.

---

## Architecture and data flow

\`\`\`
Next.js App Router / React / Tailwind CSS
                    |
                    | JSON over HTTP + JWT
                    v
FastAPI / Uvicorn / SQLAlchemy
          |             |             |
       PostgreSQL     ICS feeds    Google Gemini
\`\`\`

### Frontend

- \`frontend/app/\` contains the landing, auth, onboarding, dashboard, assignments, timetable, challenge, about, and documentation routes.
- \`frontend/components/Navbar.tsx\` provides authentication-aware navigation, appearance controls, and sign out.
- \`frontend/lib/constants.tsx\` defines the available themes and landing-page feature cards.
- \`react-markdown\` and \`remark-gfm\` render this page from the \`README_CONTENT\` constant.

### Backend

- \`backend/app/main.py\` creates the FastAPI app, database tables, CORS policy, and \`/api/v1\` router.
- \`backend/app/api/v1/endpoints/\` implements auth, user, dashboard, assignment, and challenge routes.
- \`backend/app/services/ics_parser.py\` fetches and normalizes ICS feeds.
- \`backend/app/services/ai_service.py\` calls Gemini for the daily briefing, chat, and Arena questions.
- \`backend/app/models/\` and \`backend/app/schemas/\` define persistence and API contracts.

### Request lifecycle

1. A user registers with a \`.ac.uk\` address and confirms the email OTP.
2. Login returns a JWT, which the browser stores for authenticated API calls.
3. Onboarding saves university and course context.
4. The dashboard fetches current workload and schedule data, then supplies that context to the AI briefing and assistant.
5. ICS-backed pages refresh live feeds while retaining a local cached view.
6. Arena completion sends earned XP back to the user endpoint.

---

## API map

Protected routes use an \`Authorization\` header containing the issued JWT.

| Area | Routes |
| --- | --- |
| Authentication | \`POST /api/v1/auth/login\`, \`/register\`, \`/verify-registration\`, \`/forgot-password\`, \`/reset-password\` |
| User | \`GET /api/v1/users/me\`, university list, profile, settings, ICS-link, and XP endpoints |
| Dashboard | \`GET /api/v1/dashboard/\`, \`/dashboard\`, \`/dashboard/assignments/live\`, \`/dashboard/timetable/live\` |
| Assistant | \`POST /api/v1/dashboard/chat/\`, \`GET /api/v1/dashboard/chat/history\` |
| Assignments | CRUD under \`/api/v1/assignments/\` and \`POST /api/v1/assignments/sync-canvas\` |
| Challenge | \`POST /api/v1/challenge/generate\` |

---

## Security, limits, and known boundaries

- Passwords are hashed with bcrypt and sessions use JWT bearer tokens.
- Registration, password reset, profile edits, and account deletion use six-digit email OTPs where applicable.
- Backend queries scope user-owned assignments and chat messages to the authenticated user.
- Chat is limited to ten requests per minute. The browser limits Arena starts to three per day.
- The backend currently allows the local frontend origin and the frontend uses a local API URL. Production deployments must move secrets and API URLs to environment variables, restrict CORS, use HTTPS, and rotate the JWT secret.
- ICS feeds are fetched on demand. They remain dependent on the university or LMS feed being valid and reachable.

---

## Run locally

### Backend

\`\`\`powershell
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
\`\`\`

Configure the database, \`GEMINI_API_KEY\`, JWT secret, and email provider before starting the API. Keep credentials in environment variables.

### Frontend

\`\`\`powershell
cd frontend
npm install
npm run dev
\`\`\`

Open [http://localhost:3000](http://localhost:3000). Use \`npm run build\` and \`npm run start\` for a production build, or \`npm run lint\` for ESLint.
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
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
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