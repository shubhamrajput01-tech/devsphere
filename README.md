# DevSphere

A unified developer workspace with a Next.js 15, React 19, TypeScript and Tailwind CSS frontend, a Python FastAPI backend, and Prisma-managed SQLite storage.

DevSphere combines a browser IDE, DSA practice with real code execution, Git-style repositories, a developer community, learning roadmaps, job opportunities, notifications and AI assistance behind one persistent account.

## Features

- Email/password sessions plus optional GitHub and Google OAuth
- Role-aware onboarding for developers and recruiters
- Real dashboard metrics derived from database records
- Monaco-based IDE with autosave, stdin, local drafts, ZIP import/export and AI help
- Code execution with a local JavaScript VM or remote Judge0/Piston
- DSA library with curated problems, custom problems, hidden-test-safe verdicts and discussions
- Repositories with files, commits, branches, diffs, issues, pull requests and GitHub import
- Community feed with posts, comments, likes, saves, follows and connections
- Learning roadmaps with lessons, exercises, mini-projects and progress tracking
- Job board with applications and recruiter review workflow
- Notification center with real database notifications and granular preferences
- Public developer portfolio pages

## Requirements

- Node.js 20+
- npm 10+
- Python 3.11+
- SQLite for local development (no external database service required)

For production, switch `prisma/schema.prisma` from `sqlite` to `postgresql` and provide a PostgreSQL `DATABASE_URL`.

## Local setup

```bash
cd C:\xampp\htdocs\devsphere
npm install
copy .env.example .env
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Run the backend and frontend in two terminals:

```bash
npm run api
npm run dev
```

Open `http://localhost:3000`. All `/api/*` requests are proxied by Next.js to `http://127.0.0.1:8000`. Set `PYTHON_API_URL` before starting Next.js (and before `npm run build` for production) to change that target.

The seed script creates 12 original practice problems and 9 learning roadmaps. To also create a demo account, set `SEED_DEMO_DATA=true` in `.env` before seeding. Demo content is explicitly labelled as sample data and is never used to fabricate dashboard metrics.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Prisma database connection. Defaults to `file:./dev.db`. |
| `AUTH_SECRET` | Secret used to sign JWT session cookies. Generate a strong value in production. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Enable GitHub OAuth. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Enable Google OAuth. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Enable AI hints/chat. Without a key the API returns a clear configuration error. |
| `JUDGE0_URL`, `JUDGE0_API_KEY` | Remote Judge0 executor for non-JavaScript languages. |
| `PISTON_URL` | Alternative remote executor. Judge0 takes precedence. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Password reset and verification emails. In development a reset token is returned in the API response instead. |
| `NEXT_PUBLIC_APP_URL` | Public base URL used in OAuth callbacks and emails. |
| `PYTHON_API_URL` | FastAPI target for Next.js `/api/*` rewrites. Defaults to `http://127.0.0.1:8000`. |
| `SEED_DEMO_DATA` | Set to `true` to create sample profiles, posts and projects while seeding. |

OAuth buttons are hidden until their provider credentials are configured.

## Scripts

```bash
npm run dev       # start Next.js frontend
npm run api       # start FastAPI backend with reload
npm run api:start # start FastAPI backend without reload
npm run build     # generate Prisma Client and build production app
npm run start     # start production frontend server
npx tsc --noEmit  # typecheck
npx prisma studio # inspect database
```

## Code execution

JavaScript and Python run in local subprocesses with stdin supplied as `INPUT` and output captured from `print()`/`console.log()`. Execution timeout is enforced by the backend.

Java, C++, C, TypeScript, SQL, HTML and CSS execution require `JUDGE0_URL` or `PISTON_URL`. Remote adapters inject `INPUT` and a small `print()` shim where needed. Submissions store verdict, runtime, memory and test counts; hidden test content is never returned to the client.

## Architecture

- `src/app/(auth)` — public authentication and onboarding pages
- `src/app/(app)` — authenticated application shell and product pages
- `backend/app` — FastAPI routers, shared DB/auth helpers, code execution and recommendations
- `src/components` — shared UI, shell, heatmap and editor components
- `src/lib` — browser API client and shared UI utilities
- `src/app/api` — legacy Next.js route handlers, bypassed by the `/api/*` rewrite
- `prisma/schema.prisma` — relational data model
- `docs/` — architecture, feature, database, API and phase plans

Detailed notes live in `docs/ARCHITECTURE.md` and `docs/API.md`.

## Production notes

- Replace the development `AUTH_SECRET`.
- Use PostgreSQL and run versioned migrations before rollout.
- Configure SMTP, OAuth and a remote code executor.
- Do not expose local JavaScript/Python subprocess execution as a multi-tenant production executor; use Judge0/Piston with containers and resource limits.
- Keep API keys server-side. Only `NEXT_PUBLIC_*` values are exposed to the browser.
