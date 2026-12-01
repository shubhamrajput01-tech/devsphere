# DevSphere — Phased Implementation Plan

## Phase 1 — Core MVP (this build)
1. Project scaffold, Prisma schema, migrations, seed library.
2. Auth, onboarding, roles, settings, app shell, themes.
3. Dashboard from real aggregates + contribution heatmap.
4. Monaco editor with projects, files, autosave, ZIP import/export, execution adapter.
5. DSA problems, real submissions, verdicts, history, recommendations.
6. Basic repositories (create, files, commits, branches, diffs) + responsive UI.

## Phase 2 — Collaboration
7. Issues, pull requests, reviews, GitHub import.
8. Developer profiles, follows, connections, posts, comments, likes, feed.
9. Repository collaboration and role-based access.

## Phase 3 — Career & intelligence
10. Roadmaps, lessons, progress, custom goals.
11. Jobs, companies, applications, recruiter tooling.
12. AI assistant, notifications, preferences, advanced analytics.

## Status
Phases 1–3 are implemented in this repository. Modules that require an external service
(execution, AI, OAuth, SMTP, GitHub import) work when the corresponding environment variables
are configured and surface a clear configuration error otherwise — they never fabricate results.
