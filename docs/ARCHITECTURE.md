# DevSphere — System Architecture

## Overview

DevSphere is a single Next.js application with a shared account model. Every module reads and
writes the same database, so activity in one module (e.g. solving a problem) immediately changes
another (dashboard stats, recommendations, roadmap progress, notifications).

```
Browser (React / Tailwind / Monaco)
        |
        | HTTPS + JSON (httpOnly JWT cookie)
        v
Next.js App Router
  - Server Components (initial data, authorization)
  - Route Handlers (/api/*) — validation with Zod, service-layer calls
        |
        +--> Prisma ORM --> PostgreSQL (production) / SQLite (local dev)
        |
        +--> Sandbox adapter --> Judge0 / Piston (untrusted code, never app server)
        |
        +--> AI adapter --> OpenAI-compatible API (key stays server-side)
        |
        +--> Mail adapter --> SMTP (verification + reset, token hashed at rest)
```

## Layers

| Layer | Responsibility |
| --- | --- |
| `src/app` | Routes. Server components fetch data; route handlers expose REST endpoints. |
| `src/components` | Reusable UI, app shell, module-specific widgets. Client components where interactive. |
| `src/lib/auth.ts` | Sessions (jose JWT in httpOnly cookie), password hashing, role checks, CSRF origin check. |
| `src/lib/db.ts` | Prisma client singleton. |
| `src/lib/validations.ts` | Zod schemas shared by API routes. |
| `src/lib/sandbox.ts` | Execution adapter. JS runs in an isolated `node:vm` with time limits for local dev; other languages require Judge0/Piston. |
| `src/lib/judge.ts` | Judge0/Piston client with verdict mapping. |
| `src/lib/ai.ts` | Server-only AI proxy with rate limiting and prompt construction. |
| `src/lib/git.ts` | Content-addressed file/commit model (snapshots, branches, diffs, fast-forward merges). |

## Multi-tenancy & authorization

Every data row is scoped by `userId`. Route handlers call `requireUser()` then verify ownership
(`where: { id, userId: session.userId }`). Private repositories, hidden test cases, submissions
and notifications are only readable by their owner. Recruiter-only endpoints check `role`.

## Trust boundaries

- User code is **never** run with application privileges. The local JS sandbox disables `require`,
  `process`, network and filesystem access and enforces a wall-clock timeout. Production uses
  Judge0/Piston in a separate container, with CPU/memory limits.
- Hidden test inputs/outputs are never serialized to the client; only pass/fail counts are returned.
- Secrets only exist in server environment variables.
- All mutating API requests are same-origin checked (`Origin` header) and rate limited.

## Deployment topology

- Web: Vercel / any Node host (`npm run build && npm start`).
- DB: managed PostgreSQL; set `DATABASE_URL`, run `npm run db:migrate`.
- Executors: separate Judge0 or Piston service; set `JUDGE0_URL` / `PISTON_URL`.
- Object storage (S3-compatible) is the documented extension point for uploaded assets;
  this build stores small text files in PostgreSQL/SQLite and validates size/type.
