"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Circle, ExternalLink } from "lucide-react";
import { api, patch, post } from "@/lib/client-api";
import { ErrorBanner, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

type Lesson = {
  id: string; order: number; title: string; content: string; resourceUrl: string | null;
  type: string; exercises: string | null; miniProject: string | null; completed: boolean;
};
type Roadmap = {
  id: string; slug: string; title: string; description: string; pathType: string; color: string;
  enrolled: boolean; lastLessonId: string | null; lessons: Lesson[];
};

export default function RoadmapDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <RoadmapDetail slug={slug} />;
}

function RoadmapDetail({ slug }: { slug: string }) {
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [activeId, setActiveId] = useState("");
  const [error, setError] = useState("");

  function load() {
    setError("");
    api<Roadmap>(`/api/roadmaps/${slug}`).then((data) => {
      setRoadmap(data);
      setActiveId((current) => current || data.lastLessonId || data.lessons[0]?.id || "");
    }).catch((err) => setError(err.message));
  }
  useEffect(load, [slug]);

  async function enroll() {
    try {
      await post(`/api/roadmaps/${slug}/enroll`, {});
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not enroll in this roadmap."); }
  }

  async function toggleLesson(lesson: Lesson) {
    try {
      await patch(`/api/roadmaps/${slug}/progress`, { lessonId: lesson.id, completed: !lesson.completed });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update progress."); }
  }

  if (error && !roadmap) return <ErrorBanner message={error} />;
  if (!roadmap) return <Spinner />;
  const active = roadmap.lessons.find((lesson) => lesson.id === activeId) ?? roadmap.lessons[0];
  const completedCount = roadmap.lessons.filter((lesson) => lesson.completed).length;

  return (
    <div className="animate-in space-y-4">
      <Link href="/roadmap" className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-brand-400"><ArrowLeft size={13} />All roadmaps</Link>
      <div className="panel p-5" style={{ borderTopColor: roadmap.color, borderTopWidth: 3 }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-xl font-semibold">{roadmap.title}</h1><p className="mt-2 max-w-2xl text-sm text-fg-muted">{roadmap.description}</p></div>
          {!roadmap.enrolled && <button className="btn-primary" onClick={enroll}>Enroll in path</button>}
        </div>
        <div className="mt-4 flex items-center gap-3 text-xs text-fg-muted"><span>{completedCount}/{roadmap.lessons.length} complete</span><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-raised"><div className="h-full rounded-full" style={{ width: `${roadmap.lessons.length ? (completedCount / roadmap.lessons.length) * 100 : 0}%`, backgroundColor: roadmap.color }} /></div></div>
      </div>
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="panel h-fit p-3">
          <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">Curriculum</p>
          <div className="space-y-1">
            {roadmap.lessons.map((lesson) => (
              <button key={lesson.id} onClick={() => setActiveId(lesson.id)} className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-xs", active?.id === lesson.id ? "bg-brand-500/10 text-brand-400" : "text-fg-muted hover:bg-surface-hover")}>
                {lesson.completed ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" /> : <Circle size={14} className="mt-0.5 shrink-0 text-fg-subtle" />}
                <span><span className="block font-medium">{lesson.order}. {lesson.title}</span><span className="text-[10px] uppercase text-fg-subtle">{lesson.type}</span></span>
              </button>
            ))}
          </div>
        </div>
        {active ? (
          <div className="panel p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs uppercase tracking-wide text-fg-subtle">Lesson {active.order}</p><h2 className="mt-1 text-lg font-semibold">{active.title}</h2></div>
              <button className={cn("btn-outline", active.completed && "border-emerald-500/30 text-emerald-400")} onClick={() => toggleLesson(active)}><Check size={14} />{active.completed ? "Completed" : "Mark complete"}</button>
            </div>
            <div className="prose-invert mt-5 max-w-none space-y-4 whitespace-pre-wrap text-sm leading-relaxed text-fg-muted">{active.content}</div>
            {active.exercises && (
              <div className="mt-6 rounded-xl border border-brand-500/20 bg-brand-500/5 p-4">
                <h3 className="text-sm font-semibold text-brand-400">Practice exercise</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm text-fg-muted">{active.exercises}</p>
                <Link href="/practice" className="btn-primary mt-3">Open DSA practice</Link>
              </div>
            )}
            {active.miniProject && (
              <div className="mt-4 rounded-xl border border-violet-500/20 bg-violet-500/5 p-4">
                <h3 className="text-sm font-semibold text-violet-400">Mini project</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm text-fg-muted">{active.miniProject}</p>
                <Link href="/editor?new=1" className="btn-outline mt-3">Start coding</Link>
              </div>
            )}
            {active.resourceUrl && <a href={active.resourceUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-xs text-brand-400 hover:underline">Reference resource <ExternalLink size={12} /></a>}
          </div>
        ) : <div className="panel p-8 text-center text-sm text-fg-muted">No lessons in this roadmap yet.</div>}
      </div>
    </div>
  );
}
