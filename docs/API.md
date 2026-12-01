# DevSphere — API Endpoint Plan

All routes are under `/api`. Mutations require a session and a same-origin `Origin` header.
Responses are JSON `{ data }` or `{ error: { message, code } }`.

## Auth
| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create account (validated, hashed password) |
| POST | `/api/auth/login` | Issue httpOnly session cookie |
| POST | `/api/auth/logout` | Revoke session |
| GET | `/api/auth/me` | Current user + profile |
| POST | `/api/auth/forgot-password` | Create hashed reset token |
| POST | `/api/auth/reset-password` | Redeem token, set new password |
| POST | `/api/auth/verify-email` | Redeem verification token |
| GET | `/api/auth/oauth/[provider]` | Redirect to GitHub/Google |
| GET | `/api/auth/oauth/[provider]/callback` | Create/link account |
| PATCH | `/api/account` | Edit account, change password, delete account |
| POST | `/api/onboarding` | Save onboarding profile |

## Workspace
| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | `/api/projects` | List / create coding projects |
| GET/PATCH/DELETE | `/api/projects/[id]` | Load / save / delete project + files |
| POST | `/api/execute` | Run code in sandbox (stdout/stderr/errors) |
| POST | `/api/submissions` | Submit to problem, return real verdict |
| GET | `/api/submissions?problemId=` | Submission history |
| GET | `/api/problems` | Filter by difficulty/topic/search |
| GET | `/api/problems/[slug]` | Problem detail (no hidden tests) |
| GET | `/api/recommendations` | Personalized problems |
| GET | `/api/dashboard` | Aggregated real stats + heatmap |

## Repositories
| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | `/api/repositories` | List / create repo |
| GET/PATCH/DELETE | `/api/repositories/[id]` | Repo detail / settings |
| PUT | `/api/repositories/[id]/files` | Write file(s) in working tree |
| POST | `/api/repositories/[id]/commits` | Commit staged snapshot |
| GET | `/api/repositories/[id]/commits` | History + diff |
| POST | `/api/repositories/[id]/branches` | Create / switch / merge branch |
| GET | `/api/repositories/[id]/diff` | Compare branches/commits |
| GET/POST | `/api/repositories/[id]/issues` | Issue list / create |
| PATCH | `/api/repositories/[id]/issues/[issueId]` | Status, labels, assignee |
| GET/POST | `/api/repositories/[id]/pulls` | PR list / create |
| PATCH | `/api/repositories/[id]/pulls/[prId]` | Review / merge / close |
| POST | `/api/repositories/import-github` | Import via GitHub API token |

## Community & career
| Method | Path | Purpose |
| --- | --- | --- |
| GET/PATCH | `/api/profile` | Own profile |
| GET | `/api/profile/[username]` | Public developer profile |
| POST/DELETE | `/api/follow/[userId]` | Follow / unfollow |
| POST | `/api/connections` | Send / accept / reject request |
| GET/POST | `/api/posts` | Feed / create post |
| POST/DELETE | `/api/posts/[id]/like` | Like / unlike |
| POST | `/api/posts/[id]/comments` | Comment |
| GET/POST | `/api/jobs` | Search / publish job (recruiter) |
| POST | `/api/jobs/[id]/apply` | Apply to job |
| PATCH | `/api/applications/[id]` | Shortlist / reject (recruiter) |
| GET | `/api/search` | Global cross-module search |
| GET/PATCH | `/api/notifications` | List / mark read |
| PATCH | `/api/notifications/preferences` | Preferences |

## Learning & intelligence
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/roadmaps` | Paths with progress |
| GET | `/api/roadmaps/[slug]` | Lessons + milestones |
| POST | `/api/roadmaps/[slug]/progress` | Complete a lesson |
| POST | `/api/goals` | Custom learning goal |
| POST | `/api/ai` | Chat assistant (rate limited, selection-aware) |
| POST | `/api/ai/hint` | Gradual practice hints |
