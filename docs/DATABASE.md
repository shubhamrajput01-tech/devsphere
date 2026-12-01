# DevSphere — Database Schema

Provider: PostgreSQL in production, SQLite for local development. Prisma schema is the source
of truth (`prisma/schema.prisma`). Cascade deletes are used for owned child records.

## Entities (summary)

| Model | Key fields / relations |
| --- | --- |
| User | id, email (unique), passwordHash, name, role (DEVELOPER/RECRUITER), emailVerified, onboarded, profile, sessions, owned repos, submissions, posts… |
| Profile | userId (1:1), headline, about, avatarUrl, location, skills, languages, education, experience, certificates, links, isPublic, resumeUrl |
| Skill | name (unique), users, jobs, problems |
| Session | tokenHash, userId, expiresAt |
| VerificationToken | tokenHash, userId, type, expiresAt |
| Connection | requesterId, receiverId, status (PENDING/ACCEPTED/REJECTED) |
| Follow | followerId, followingId (unique pair) |
| Post | authorId, body, resourceUrl, type, likes, comments, saves |
| Comment | postId, authorId, body |
| Like / Save | postId, userId (unique pair) |
| Project | userId, name, language, files[], updatedAt |
| ProjectFile | projectId, path, content, language |
| Repository | ownerId, name, description, visibility, defaultBranch, githubUrl, commits, branches, files, issues, PRs |
| RepoFile | repositoryId, path, content, branch, blobHash |
| Commit | repositoryId, sha, message, authorId, parentSha, snapshot JSON, createdAt |
| Branch | repositoryId, name, headSha |
| Issue | repositoryId, authorId, number, title, body, labels, assigneeId, status |
| PullRequest | repositoryId, authorId, number, title, body, sourceBranch, targetBranch, status, comments |
| CodingProblem | slug, title, statement, inputFormat, outputFormat, constraints, examples, tags, difficulty, editorial, points |
| TestCase | problemId, input, expectedOutput, isHidden |
| Submission | userId, problemId, language, code, verdict, passed, total, runtimeMs, memoryKb, createdAt |
| Roadmap | slug, title, description, pathType, milestones |
| Lesson | roadmapId, order, title, content, resourceUrl, type |
| UserProgress | userId, lessonId, completedAt; userId, roadmapId, lastLessonId |
| LearningGoal | userId, text, targetDate, completed |
| Job | recruiterId, companyId, title, description, skills, location, type, experience, verified, externalUrl |
| Company | ownerId, name, description, website, verified |
| Application | jobId, applicantId, status, coverLetter, applyUrl |
| Notification | userId, type, title, body, link, read, createdAt |
| NotificationPreference | userId, channel flags |
| Achievement | userId, label, source, earnedAt |
| Event | title, startsAt, url, community |

## Indexes
Unique emails/slugs/pairs; indexes on `Submission(userId, createdAt)`,
`Submission(problemId, verdict)`, `Notification(userId, read)`, `RepoFile(repositoryId, branch, path)`,
`Post(createdAt)`, `Application(jobId, status)`, and full-text-ready text columns.

## Migrations
`npm run db:migrate` creates versioned SQL in `prisma/migrations`. `npm run db:push` is for quick
local prototyping. `npm run db:seed` inserts only the curated problem/roadmap library plus an
explicit demo account when `SEED_DEMO_DATA=true` (all demo content is labelled in the UI).
