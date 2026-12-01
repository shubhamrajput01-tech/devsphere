# DevSphere — Feature Breakdown

## Shared shell
Collapsible sidebar (8 primary modules), top bar with global search, notifications, quick-create,
theme switcher and profile menu. Dark + light themes. Fully responsive.

## 1. Auth & onboarding
Register, login, logout, password reset (hashed token, single-use), email verification, account
edit/delete, optional GitHub/Google OAuth, developer vs recruiter roles. Onboarding captures
languages, skill level, interests, goals, preferred language and career goal; these personalize
dashboard, roadmap and problem recommendations.

## 2. Dashboard
Greeting + learning goal, activity metrics (solved, submissions, streak, accuracy, languages),
recent projects/repos, learning progress, community feed, events, and a real contribution heatmap.
Every number is aggregated from stored rows; new accounts start at zero.

## 3. Code editor
Monaco with file explorer, folders, search, multi-tab editing, bottom terminal/output/problems
tabs, language selector (C, C++, Java, Python, JS, TS, HTML, CSS, SQL), run with stdout/stderr/
compile errors/time/memory, autosave, local recovery, ZIP export/import, saved projects.

## 4. DSA practice
Curated problems with statement, formats, constraints, examples, tags, difficulty, hints and
editorial. Split workspace with Monaco and discussion. Real submissions: executed against sample
+ hidden cases, verdicts Accepted / WA / CE / RE / TLE / MLE, history, topic filters, daily
challenge, recommendations from weak topics and solved history.

## 5. Projects & repositories
Public/private repos with README/license/gitignore templates, browser file editing, ZIP download,
commits with snapshots, branches, checkout, diffs, fast-forward merge, commit history, revert,
issues (labels, assignee, comments, open/closed), pull requests (branch compare, diff, review,
merge), GitHub import via API token, CI status shown only when a real check exists.

## 6. Community
Public/private developer profiles, headline/about/education/experience/skills/projects/certificates/
links, follow, connection requests, feed, posts, likes, comments, saves, resource sharing, skill
search, achievements from real submissions.

## 7. Jobs
Recruiter company profiles, job/internship listings, filters (skill, experience, location, type),
save, apply (external link or integrated), applications inbox, shortlist, verified vs unverified
badging. No seeded or fabricated listings.

## 8. Learning roadmap
Eight paths with topics, lessons/resources, exercises, mini-projects, tests and milestones.
Progress tracking, resume from last lesson, custom goals, problem recommendations tied to the
most recently studied topic.

## 9. AI assistant
Chat panel beside the editor, selection-aware prompts, explain/debug/review/hint modes,
gradual hints for practice, reasoning-first answers, server-held API key, rate limits.

## 10. Notifications & activity
Notifications for follows, connections, comments, likes, repo events, PRs, applications,
challenges and milestones, with read/unread state and preference toggles.
