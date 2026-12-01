"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight, BookOpen, CheckCircle2, Clock3, Code2, Flame, FolderGit2,
  GitCommitHorizontal, Target, Users,
} from "lucide-react";
import { api } from "@/lib/client-api";
import { cn, formatDate, parseJson, relativeTime } from "@/lib/utils";
import { Avatar, Badge, Card, EmptyState, ErrorBanner, PageHeader, ProgressBar, Spinner, StatCard } from "@/components/ui";
import { ContributionHeatmap } from "@/components/contribution-heatmap";
import { useTour } from "@/components/onboarding-tour";

type DashboardData = {
  user: { name: string; role: string; careerGoal: string | null; skillLevel: string | null; goals: string | null; preferredLanguage: string | null; emailVerified: boolean };
  profile: { headline: string | null; skills: string[] } | null;
  stats: { solved: number; submissions: number; streak: number; accuracy: number; languages: { language: string; count: number }[] };
  projects: { id: string; name: string; language: string; updatedAt: string }[];
  repositories: { id: string; name: string; visibility: string; updatedAt: string; _count: { commits: number; issues: number } }[];
  progress: { id: string; slug: string; title: string; color: string; completed: number; total: number; nextLesson: { id: string; title: string } | null }[];
  goals: { id: string; text: string; targetDate: string | null }[];
  feed: { id: string; body: string; createdAt: string; author: { name: string; avatarUrl: string | null; profile: { headline: string | null } | null }; _count: { likes: number; comments: number } }[];
  events: { id: string; title: string; description: string | null; startsAt: string; url: string | null }[];
  recommendations: { slug: string; title: string; difficulty: string; topics: string[]; reason: string }[];
  daily: { slug: string; title: string; difficulty: string; topics: string[] } | null;
  achievements: { id: string; label: string; earnedAt: string }[];
  heatmap: { date: string; count: number }[];
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const { startTour } = useTour();

  useEffect(() => {
    try {
      if (window.localStorage.getItem("devsphere-tour-v1") === "done") return;
    } catch {
      undefined;
    }
    const timer = window.setTimeout(startTour, 900);
    return () => window.clearTimeout(timer);
  }, [startTour]);

  function load() {
    setError("");
    api<DashboardData>("/api/dashboard").then(setData).catch((err) => setError(err.message));
  }

  useEffect(load, []);

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <Spinner label="Loading your workspace…" />;

  const goalLabel = data.user.goals || (data.user.careerGoal ? data.user.careerGoal.replaceAll("_", " ").toLowerCase() : "build consistent practice habits");
  const difficultyTone = (value: string) => (value === "EASY" ? "green" : value === "MEDIUM" ? "yellow" : "red") as "green" | "yellow" | "red";

  return (
    <div className="animate-in space-y-6">
      <section data-tour="welcome" className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{data.user.name.split(" ")[0]}&apos;s workspace</h1>
            <p className="mt-1 truncate text-xs text-fg-muted">
              Current goal: <span className="text-fg">{goalLabel}</span>
              {data.profile?.headline && <> · {data.profile.headline}</>}
            </p>
          </div>
          <Link href="/editor" className="btn-primary"><Code2 size={16} />Open editor</Link>
        </div>
        {!data.user.emailVerified && (
          <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            Verify your email from the link sent at sign-up to unlock the full experience.
          </div>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Problems solved" value={data.stats.solved} hint="distinct accepted problems" icon={<CheckCircle2 size={17} />} />
        <StatCard label="Submissions" value={data.stats.submissions} hint="all recorded attempts" icon={<Code2 size={17} />} />
        <StatCard label="Coding streak" value={`${data.stats.streak}d`} hint="consecutive active days" icon={<Flame size={17} />} />
        <StatCard label="Accuracy" value={`${data.stats.accuracy}%`} hint="accepted / submissions" icon={<Target size={17} />} />
        <StatCard label="Languages" value={data.stats.languages.length} hint={data.stats.languages.map((item) => item.language).slice(0, 3).join(", ") || "none used yet"} icon={<GitCommitHorizontal size={17} />} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Coding activity" action={<span className="text-xs text-fg-subtle">Last 365 days</span>}>
            <ContributionHeatmap days={data.heatmap} />
          </Card>

          <Card title="Project overview" action={<Link href="/repositories" className="text-xs text-brand-400 hover:underline">View all</Link>}>
            {data.projects.length === 0 && data.repositories.length === 0 ? (
              <EmptyState
                icon={<FolderGit2 size={26} />}
                title="No projects yet"
                description="Create a coding session in the editor or a repository to see it here."
                action={<Link href="/editor?new=1" className="btn-primary">Create a project</Link>}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.projects.map((project) => (
                  <Link key={project.id} href={`/editor?project=${project.id}`} className="rounded-lg border border-surface-line bg-surface-base p-3 transition-colors hover:border-brand-500/40">
                    <div className="flex items-center gap-2"><Code2 size={15} className="text-brand-400" /><span className="truncate text-sm font-medium">{project.name}</span></div>
                    <p className="mt-1 text-xs text-fg-muted">Coding project · {project.language}</p>
                    <p className="mt-2 text-[11px] text-fg-subtle">Updated {relativeTime(project.updatedAt)}</p>
                  </Link>
                ))}
                {data.repositories.map((repo) => (
                  <Link key={repo.id} href={`/repositories/${repo.id}`} className="rounded-lg border border-surface-line bg-surface-base p-3 transition-colors hover:border-brand-500/40">
                    <div className="flex items-center gap-2"><FolderGit2 size={15} className="text-accent-400" /><span className="truncate text-sm font-medium">{repo.name}</span></div>
                    <p className="mt-1 text-xs text-fg-muted">{repo.visibility.toLowerCase()} · {repo._count.commits} commits · {repo._count.issues} issues</p>
                    <p className="mt-2 text-[11px] text-fg-subtle">Updated {relativeTime(repo.updatedAt)}</p>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card title="Community activity" action={<Link href="/community" className="text-xs text-brand-400 hover:underline">Open feed</Link>}>
            {data.feed.length === 0 ? (
              <EmptyState icon={<Users size={24} />} title="Your feed is quiet" description="Follow developers in the community to see their posts here." action={<Link href="/community" className="btn-outline">Find developers</Link>} />
            ) : (
              <div className="space-y-4">
                {data.feed.map((post) => (
                  <div key={post.id} className="flex gap-3">
                    <Avatar name={post.author.name} url={post.author.avatarUrl} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{post.author.name}</span>
                        <span className="text-xs text-fg-subtle">{relativeTime(post.createdAt)}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-fg-muted">{post.body}</p>
                      <p className="mt-1 text-[11px] text-fg-subtle">{post._count.likes} likes · {post._count.comments} comments</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Learning progress">
            {data.progress.length === 0 ? (
              <EmptyState icon={<BookOpen size={24} />} title="No roadmap selected" description="Choose a path to track lessons and resume where you stopped." action={<Link href="/roadmap" className="btn-outline">Browse roadmaps</Link>} />
            ) : (
              <div className="space-y-4">
                {data.progress.map((item) => (
                  <div key={item.id}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/roadmap/${item.slug}`} className="font-medium hover:text-brand-400">{item.title}</Link>
                      <span className="text-xs text-fg-muted">{item.completed}/{item.total}</span>
                    </div>
                    <div className="mt-2"><ProgressBar value={item.completed} max={item.total} /></div>
                    {item.nextLesson && <p className="mt-1.5 text-xs text-fg-subtle">Next: {item.nextLesson.title}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {data.daily && (
            <Card title="Daily challenge">
              <Link href={`/practice/${data.daily.slug}`} className="group block">
                <h3 className="font-medium group-hover:text-brand-400">{data.daily.title}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge tone={difficultyTone(data.daily.difficulty)}>{data.daily.difficulty.toLowerCase()}</Badge>
                  {data.daily.topics.slice(0, 3).map((topic) => <Badge key={topic}>{topic}</Badge>)}
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-xs text-brand-400">Solve today <ArrowRight size={13} /></span>
              </Link>
            </Card>
          )}

          <Card title="Recommended for you">
            {data.recommendations.length === 0 ? (
              <p className="text-sm text-fg-muted">Solve a few problems and we&apos;ll tailor this list.</p>
            ) : (
              <div className="space-y-3">
                {data.recommendations.map((problem) => (
                  <Link key={problem.slug} href={`/practice/${problem.slug}`} className="block rounded-lg border border-surface-line bg-surface-base p-3 transition-colors hover:border-brand-500/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{problem.title}</span>
                      <Badge tone={difficultyTone(problem.difficulty)}>{problem.difficulty.toLowerCase()}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-fg-subtle">{problem.reason}</p>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card title="Upcoming events">
            {data.events.length === 0 ? <p className="text-sm text-fg-muted">No events scheduled.</p> : (
              <div className="space-y-3">
                {data.events.map((event) => (
                  <div key={event.id} className="flex gap-3">
                    <Clock3 size={16} className="mt-0.5 shrink-0 text-accent-400" />
                    <div>
                      <p className="text-sm font-medium">{event.title}</p>
                      <p className="text-xs text-fg-subtle">{formatDate(event.startsAt)}</p>
                      {event.url && <Link href={event.url} className="text-xs text-brand-400 hover:underline">View details</Link>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {data.achievements.length > 0 && (
            <Card title="Recent achievements">
              <div className="space-y-2">
                {data.achievements.map((item) => (
                  <div key={item.id} className="text-sm">{item.label}</div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
