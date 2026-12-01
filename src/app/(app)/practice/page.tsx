"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Filter, Plus, Search, X } from "lucide-react";
import { api, post } from "@/lib/client-api";
import { Badge, Card, EmptyState, ErrorBanner, PageHeader, Spinner, StatCard } from "@/components/ui";
import { cn } from "@/lib/utils";

type Problem = {
  id: string;
  slug: string;
  title: string;
  number: number;
  difficulty: string;
  topics: string[];
  points: number;
  solved: boolean;
  submissions: number;
  isDaily: boolean;
};
type TopicProblem = { slug: string; title: string; number: number; difficulty: string; solved: boolean };
type TopicGroup = {
  name: string;
  total: number;
  solved: number;
  byDifficulty: Record<string, number>;
  problems: TopicProblem[];
};
type ListData = { problems: Problem[]; topics: string[]; topicGroups: TopicGroup[]; solvedCount: number; total: number; page: number; pageSize: number; totalPages: number };
type Recommendation = { slug: string; title: string; difficulty: string; reason: string; topics: string[] };

const tone = (difficulty: string) => (difficulty === "EASY" ? "green" : difficulty === "MEDIUM" ? "yellow" : "red") as "green" | "yellow" | "red";
const label = (difficulty: string) => difficulty.charAt(0) + difficulty.slice(1).toLowerCase();
const percent = (solved: number, total: number) => (total ? Math.round((solved / total) * 100) : 0);

function ProblemTable({ problems }: { problems: Problem[] }) {
  if (!problems.length) {
    return <EmptyState icon={<Filter size={26} />} title="No problems match" description="Try a different difficulty, topic or search term." />;
  }
  return (
    <div className="panel divide-y divide-surface-line overflow-hidden">
      <div className="hidden grid-cols-[56px_1fr_110px_130px_100px] gap-3 border-b border-surface-line px-5 py-2 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle md:grid">
        <span>#</span><span>Problem</span><span>Difficulty</span><span>Topics</span><span className="text-right">Status</span>
      </div>
      {problems.map((problem) => (
        <Link
          key={problem.id}
          href={`/practice/${problem.slug}`}
          className="grid gap-2 px-5 py-3.5 transition-colors hover:bg-surface-hover md:grid-cols-[56px_1fr_110px_130px_100px] md:items-center"
        >
          <span className="font-mono text-xs text-fg-subtle">{String(problem.number).padStart(2, "0")}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">{problem.title}</span>
              {problem.isDaily && <Badge tone="violet">daily</Badge>}
            </div>
            <p className="mt-0.5 text-[11px] text-fg-subtle">{problem.points} points · {problem.submissions} submissions</p>
          </div>
          <span><Badge tone={tone(problem.difficulty)}>{label(problem.difficulty)}</Badge></span>
          <span className="truncate text-xs text-fg-muted">{problem.topics.slice(0, 2).join(", ")}</span>
          <span className="text-right">
            {problem.solved ? <Badge tone="green"><CheckCircle2 size={12} className="mr-1 inline" />Solved</Badge> : <Badge>Open</Badge>}
          </span>
        </Link>
      ))}
    </div>
  );
}

function Pagination({ data, onChange }: { data: ListData; onChange: (page: number) => void }) {
  const start = (data.page - 1) * data.pageSize + 1;
  const end = Math.min(data.total, data.page * data.pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-line bg-surface-base/40 px-4 py-3 text-xs">
      <span className="text-fg-muted">{data.total ? `${start}–${end} of ${data.total}` : "No problems"}</span>
      <div className="flex items-center gap-2">
        <button className="btn-outline px-3 py-1.5 text-xs" disabled={data.page <= 1} onClick={() => onChange(data.page - 1)}><ChevronLeft size={13} />Previous</button>
        <span className="text-fg-subtle">Page {data.page} of {data.totalPages}</span>
        <button className="btn-outline px-3 py-1.5 text-xs" disabled={data.page >= data.totalPages} onClick={() => onChange(data.page + 1)}>Next<ChevronRight size={13} /></button>
      </div>
    </div>
  );
}

export default function PracticePage() {
  const router = useRouter();
  const [data, setData] = useState<ListData | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [difficulty, setDifficulty] = useState("");
  const [topic, setTopic] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: "", difficulty: "EASY", statement: "", inputFormat: "", outputFormat: "", constraints: "",
    topics: "", examples: "", testCases: [{ input: "", output: "", hidden: false }],
  });

  const load = useCallback(() => {
    setError("");
    const params = new URLSearchParams({});
    if (difficulty) params.set("difficulty", difficulty);
    if (topic) params.set("topic", topic);
    if (status) params.set("status", status);
    if (query) params.set("q", query);
    params.set("page", String(page));
    params.set("pageSize", "50");
    api<ListData>(`/api/problems?${params}`).then(setData).catch((err) => setError(err.message));
  }, [difficulty, topic, status, query, page]);

  useEffect(() => { setPage(1); }, [difficulty, topic, status, query]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api<Recommendation[]>("/api/recommendations?limit=4").then(setRecommendations).catch(() => {});
    if (new URLSearchParams(window.location.search).get("new") === "1") {
      setCreateOpen(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  async function createProblem() {
    try {
      const result = await post<{ slug: string }>("/api/problems", {
        ...form,
        topics: form.topics.split(",").map((item) => item.trim()).filter(Boolean),
        testCases: form.testCases.filter((item) => item.input && item.output),
      });
      setCreateOpen(false);
      router.push(`/practice/${result.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create problem.");
    }
  }

  const groups = data?.topicGroups ?? [];
  const activeGroup = groups.find((group) => group.name === topic);
  const totals = groups.reduce(
    (accumulator, group) => {
      accumulator.EASY += group.byDifficulty.EASY ?? 0;
      accumulator.MEDIUM += group.byDifficulty.MEDIUM ?? 0;
      accumulator.HARD += group.byDifficulty.HARD ?? 0;
      return accumulator;
    },
    { EASY: 0, MEDIUM: 0, HARD: 0 },
  );
  const totalProblems = data?.total ?? totals.EASY + totals.MEDIUM + totals.HARD;
  const hasFilters = Boolean(difficulty || topic || status || query);

  return (
    <div className="animate-in space-y-6">
      <PageHeader
        title="DSA Practice"
        subtitle="A LeetCode-style problem library with topic tracks, difficulty levels and real judging."
        actions={<button className="btn-primary" onClick={() => setCreateOpen(true)}><Plus size={15} />New problem</button>}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Solved" value={data?.solvedCount ?? 0} icon={<CheckCircle2 size={16} />} />
        <StatCard label="Problems" value={totalProblems} icon={<BookOpen size={16} />} />
        <StatCard label="Easy" value={totals.EASY} />
        <StatCard label="Hard" value={totals.HARD} />
      </div>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2"><Search size={15} className="absolute left-3 top-3 text-fg-subtle" /><input className="input pl-9" placeholder="Search problems" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
          <select className="input" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
            <option value="">All difficulties</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
          </select>
          <select className="input" value={topic} onChange={(event) => setTopic(event.target.value)}>
            <option value="">All topics</option>
            {(data?.topics ?? []).map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <div className="flex gap-2">
            <select className="input flex-1" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Any status</option><option value="solved">Solved</option><option value="unsolved">Unsolved</option>
            </select>
            {hasFilters && <button className="btn-ghost px-3" onClick={() => { setDifficulty(""); setTopic(""); setStatus(""); setQuery(""); }}>Clear</button>}
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)_260px]">
        <Card title="Topic tracks">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setTopic("")}
              className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition", !topic ? "bg-brand-500/15 text-brand-300" : "hover:bg-surface-hover")}
            >
              <span>All problems</span><span className="text-xs text-fg-subtle">{totalProblems}</span>
            </button>
            {groups.map((group) => (
              <button
                key={group.name}
                type="button"
                onClick={() => setTopic(topic === group.name ? "" : group.name)}
                className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition", topic === group.name ? "bg-brand-500/15 text-brand-300" : "hover:bg-surface-hover")}
              >
                <span className="truncate">{group.name}</span>
                <span className="text-xs text-fg-subtle">{group.solved}/{group.total}</span>
              </button>
            ))}
          </div>
        </Card>

        <div className="min-w-0 space-y-5">
          {!data ? <Spinner /> : activeGroup ? (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-surface-line pb-4">
                <div>
                  <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{activeGroup.name}</h2><Badge tone="violet">track</Badge></div>
                  <p className="mt-1 text-xs text-fg-muted">{activeGroup.solved} solved out of {activeGroup.total} problems</p>
                </div>
                <div className="flex gap-2 text-xs">
                  <Badge tone="green">{activeGroup.byDifficulty.EASY ?? 0} easy</Badge>
                  <Badge tone="yellow">{activeGroup.byDifficulty.MEDIUM ?? 0} medium</Badge>
                  <Badge tone="red">{activeGroup.byDifficulty.HARD ?? 0} hard</Badge>
                </div>
              </div>
              <div className="mt-4"><ProblemTable problems={data.problems} /></div>
              <div className="mt-4"><Pagination data={data} onChange={setPage} /></div>
            </Card>
          ) : (
            <>
              <Card title="Explore topics" action={<span className="text-xs text-fg-subtle">Choose a track to practice</span>}>
                <div className="grid gap-3 sm:grid-cols-2">
                  {groups.map((group) => (
                    <button
                      key={group.name}
                      type="button"
                      onClick={() => setTopic(group.name)}
                      className="group rounded-xl border border-surface-line p-4 text-left transition hover:border-brand-500/40 hover:bg-surface-hover"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{group.name}</p>
                          <p className="mt-1 text-[11px] text-fg-muted">{group.total} problems · {group.solved} solved</p>
                        </div>
                        <ChevronRight size={16} className="mt-1 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-brand-300" />
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${percent(group.solved, group.total)}%` }} />
                      </div>
                      <div className="mt-3 flex gap-2 text-[10px]">
                        <Badge tone="green">{group.byDifficulty.EASY ?? 0}E</Badge>
                        <Badge tone="yellow">{group.byDifficulty.MEDIUM ?? 0}M</Badge>
                        <Badge tone="red">{group.byDifficulty.HARD ?? 0}H</Badge>
                      </div>
                    </button>
                  ))}
                </div>
              </Card>
              <Card title="All problems" action={<span className="text-xs text-fg-subtle">{data.total} total</span>}>
                <ProblemTable problems={data.problems} />
                <div className="mt-4"><Pagination data={data} onChange={setPage} /></div>
              </Card>
            </>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Recommended next">
            {recommendations.length === 0 ? <p className="text-sm text-fg-muted">Solve a problem to unlock personalized recommendations.</p> : (
              <div className="space-y-3">
                {recommendations.map((item) => (
                  <Link key={item.slug} href={`/practice/${item.slug}`} className="block rounded-lg border border-surface-line p-3 hover:border-brand-500/40">
                    <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{item.title}</span><Badge tone={tone(item.difficulty)}>{label(item.difficulty)}</Badge></div>
                    <p className="mt-1 text-[11px] text-fg-subtle">{item.reason}</p>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={() => setCreateOpen(false)}>
          <div className="panel my-6 w-full max-w-2xl p-6" onMouseDown={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Create a practice problem</h2><button className="btn-ghost h-8 w-8 px-0" onClick={() => setCreateOpen(false)} aria-label="Close"><X size={16} /></button></div>
            <div className="space-y-4">
              <div><label className="label">Title</label><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="label">Difficulty</label><select className="input" value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}><option>EASY</option><option>MEDIUM</option><option>HARD</option></select></div>
                <div><label className="label">Topics (comma separated)</label><input className="input" value={form.topics} onChange={(e) => setForm({ ...form, topics: e.target.value })} placeholder="Arrays, Strings" /></div>
              </div>
              <div><label className="label">Statement</label><textarea className="input min-h-24" value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} /></div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div><label className="label">Input format</label><input className="input" value={form.inputFormat} onChange={(e) => setForm({ ...form, inputFormat: e.target.value })} /></div>
                <div><label className="label">Output format</label><input className="input" value={form.outputFormat} onChange={(e) => setForm({ ...form, outputFormat: e.target.value })} /></div>
                <div><label className="label">Constraints</label><input className="input" value={form.constraints} onChange={(e) => setForm({ ...form, constraints: e.target.value })} /></div>
              </div>
              <div><label className="label">Examples (JSON array of {`{ input, output }`})</label><textarea className="input min-h-16 font-mono text-xs" value={form.examples} onChange={(e) => setForm({ ...form, examples: e.target.value })} placeholder='[{"input":"3 7","output":"10"}]' /></div>
              <div>
                <label className="label">Test cases</label>
                {form.testCases.map((testCase, index) => (
                  <div key={index} className="mb-2 grid grid-cols-[1fr_1fr_auto_auto] gap-2">
                    <input className="input font-mono text-xs" placeholder="input" value={testCase.input} onChange={(e) => { const next = [...form.testCases]; next[index] = { ...testCase, input: e.target.value }; setForm({ ...form, testCases: next }); }} />
                    <input className="input font-mono text-xs" placeholder="expected output" value={testCase.output} onChange={(e) => { const next = [...form.testCases]; next[index] = { ...testCase, output: e.target.value }; setForm({ ...form, testCases: next }); }} />
                    <label className="flex items-center gap-1 text-xs text-fg-muted"><input type="checkbox" checked={testCase.hidden} onChange={(e) => { const next = [...form.testCases]; next[index] = { ...testCase, hidden: e.target.checked }; setForm({ ...form, testCases: next }); }} />Hidden</label>
                    <button className="btn-ghost h-9 w-9 px-0" onClick={() => setForm({ ...form, testCases: form.testCases.filter((_, i) => i !== index) })} aria-label="Remove test case"><X size={14} /></button>
                  </div>
                ))}
                <button className="btn-outline" onClick={() => setForm({ ...form, testCases: [...form.testCases, { input: "", output: "", hidden: false }] })}>Add test case</button>
              </div>
              <button className="btn-primary w-full" onClick={createProblem}>Create problem</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
