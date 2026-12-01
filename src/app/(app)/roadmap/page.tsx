"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Circle, Plus, Target } from "lucide-react";
import { api, post, remove } from "@/lib/client-api";
import { EmptyState, ErrorBanner, Modal, PageHeader, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

type Roadmap = {
  id: string; slug: string; title: string; description: string; pathType: string; color: string;
  total: number; completed: number; enrolled: boolean; lastLessonId: string | null;
};
type Goal = { id: string; text: string; targetDate: string | null; completed: boolean };

export default function RoadmapPage() {
  const [roadmaps, setRoadmaps] = useState<Roadmap[] | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [error, setError] = useState("");
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalText, setGoalText] = useState("");

  function load() {
    api<Roadmap[]>("/api/roadmaps").then(setRoadmaps).catch((err) => setError(err.message));
    api<Goal[]>("/api/goals").then(setGoals).catch(() => undefined);
    if (new URLSearchParams(window.location.search).get("goal") === "1") {
      setGoalOpen(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }
  useEffect(load, []);

  async function enroll(slug: string) {
    try {
      await post(`/api/roadmaps/${slug}/enroll`, {});
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not enroll."); }
  }

  async function addGoal() {
    try {
      await post("/api/goals", { text: goalText });
      setGoalText("");
      setGoalOpen(false);
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not add goal."); }
  }

  async function toggleGoal(goal: Goal) {
    try {
      await api(`/api/goals/${goal.id}`, { method: "PATCH", body: JSON.stringify({ completed: !goal.completed }) });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update goal."); }
  }

  async function deleteGoal(id: string) {
    try {
      await remove(`/api/goals/${id}`);
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not delete goal."); }
  }

  return (
    <div className="animate-in space-y-5">
      <PageHeader title="Learning Roadmap" subtitle="Structured paths with lessons, exercises and mini-projects." actions={<button className="btn-primary" onClick={() => setGoalOpen(true)}><Plus size={15} />Add goal</button>} />
      {error && <ErrorBanner message={error} onRetry={() => { setError(""); load(); }} />}
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div>
          {!roadmaps ? <Spinner /> : roadmaps.length === 0 ? (
            <div className="panel p-8"><EmptyState title="No roadmaps available" description="Roadmaps will appear here once seeded." /></div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {roadmaps.map((roadmap) => {
                const percent = roadmap.total ? Math.round((roadmap.completed / roadmap.total) * 100) : 0;
                return (
                  <div key={roadmap.id} className="panel p-5" style={{ borderTopColor: roadmap.color, borderTopWidth: 3 }}>
                    <div className="flex items-start justify-between gap-2">
                      <div><h2 className="font-semibold">{roadmap.title}</h2><p className="mt-1 text-xs uppercase tracking-wide text-fg-subtle">{roadmap.pathType}</p></div>
                      {roadmap.enrolled && <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-400">Enrolled</span>}
                    </div>
                    <p className="mt-3 line-clamp-3 min-h-14 text-sm text-fg-muted">{roadmap.description}</p>
                    <div className="mt-4 flex items-center justify-between text-xs text-fg-muted"><span>{roadmap.completed}/{roadmap.total} lessons</span><span>{percent}%</span></div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-raised"><div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: roadmap.color }} /></div>
                    <div className="mt-4 flex gap-2">
                      <Link href={`/roadmap/${roadmap.slug}`} className="btn-outline flex-1 justify-center"><BookOpen size={14} />View path</Link>
                      {!roadmap.enrolled && <button className="btn-primary flex-1" onClick={() => enroll(roadmap.slug)}>Enroll</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <aside className="panel h-fit p-4">
          <h2 className="card-title flex items-center gap-2"><Target size={15} />Learning goals</h2>
          <div className="mt-3 space-y-2">
            {goals.length === 0 && <p className="text-xs text-fg-muted">No goals yet. Add one to stay focused.</p>}
            {goals.map((goal) => (
              <div key={goal.id} className="group flex items-start gap-2 rounded-lg border border-surface-line p-2">
                <button onClick={() => toggleGoal(goal)} className="mt-0.5">{goal.completed ? <CheckCircle2 size={15} className="text-emerald-400" /> : <Circle size={15} className="text-fg-subtle" />}</button>
                <div className="min-w-0 flex-1"><p className={cn("text-xs", goal.completed && "text-fg-subtle line-through")}>{goal.text}</p>{goal.targetDate && <p className="text-[10px] text-fg-subtle">Target: {new Date(goal.targetDate).toLocaleDateString()}</p>}</div>
                <button className="hidden text-fg-subtle group-hover:inline" onClick={() => deleteGoal(goal.id)}>×</button>
              </div>
            ))}
          </div>
        </aside>
      </div>
      <Modal open={goalOpen} onClose={() => setGoalOpen(false)} title="New learning goal">
        <div className="space-y-4">
          <div><label className="label">Goal</label><input className="input" autoFocus value={goalText} onChange={(event) => setGoalText(event.target.value)} placeholder="Solve 100 medium problems" /></div>
          <button className="btn-primary w-full" onClick={addGoal} disabled={!goalText.trim()}>Add goal</button>
        </div>
      </Modal>
    </div>
  );
}
