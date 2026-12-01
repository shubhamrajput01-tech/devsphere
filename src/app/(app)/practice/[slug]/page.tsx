"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { ArrowLeft, Bot, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Code2, Lightbulb, Loader2, MessageSquare, Play, Send, Trophy, XCircle } from "lucide-react";
import { api, post } from "@/lib/client-api";
import { EXECUTABLE_LANGUAGES, relativeTime, starterCodeFor } from "@/lib/utils";
import { Badge, Card, ErrorBanner, Spinner } from "@/components/ui";
import { MonacoPane } from "@/components/editor/monaco-pane";
import { AiPanel } from "@/components/editor/ai-panel";

type TestCase = { input: string; expectedOutput: string };
type Submission = { id: string; verdict: string; language: string; passed: number; total: number; createdAt: string };
type Discussion = { id: string; body: string; createdAt: string; author: { name: string; avatarUrl: string | null }; _count: { comments: number; likes: number } };
type TopicProblem = { slug: string; title: string; number: number; difficulty: string; solved: boolean };
type Detail = {
  problem: {
    id: string; slug: string; title: string; number: number; prevSlug: string | null; nextSlug: string | null;
    difficulty: string; statement: string; inputFormat: string | null;
    outputFormat: string | null; constraints: string | null; examples: { input: string; output: string; explanation?: string }[];
    hints: string[]; editorial: string | null; topics: string[]; points: number;
    accepted: number; totalSubmissions: number; topicProblems: TopicProblem[]; testCases: TestCase[];
  };
  submissions: Submission[];
  discussions: Discussion[];
};
type VerdictResult = {
  verdict: string; passed: number; total: number; runtimeMs: number | null; memoryKb: number | null;
  stderr: string; failures: { index: number; input?: string; expected?: string; actual?: string; hidden: boolean; verdict: string }[];
};

const tone = (difficulty: string) => (difficulty === "EASY" ? "green" : difficulty === "MEDIUM" ? "yellow" : "red") as "green" | "yellow" | "red";
const verdictTone = (verdict: string) => verdict === "ACCEPTED" ? "green" : verdict === "COMPILATION_ERROR" ? "orange" : verdict === "TIME_LIMIT_EXCEEDED" || verdict === "MEMORY_LIMIT_EXCEEDED" ? "yellow" : "red";

export default function ProblemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <ProblemWorkspace slug={slug} />;
}

function ProblemWorkspace({ slug }: { slug: string }) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [language, setLanguage] = useState("javascript");
  const [code, setCode] = useState(starterCodeFor("javascript"));
  const [tab, setTab] = useState<"description" | "hints" | "editorial" | "discussion" | "submissions">("description");
  const [runResults, setRunResults] = useState<{ input: string; expected: string; actual: string; pass: boolean; error: string }[] | null>(null);
  const [verdict, setVerdict] = useState<VerdictResult | null>(null);
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [selection, setSelection] = useState("");
  const [hintsShown, setHintsShown] = useState(0);
  const [comment, setComment] = useState("");

  const load = useCallback(() => {
    if (!slug) return;
    api<Detail>(`/api/problems/${slug}`).then((result) => {
      setData(result);
      const stored = localStorage.getItem(`devsphere:code:${slug}:javascript`);
      setCode(stored ?? starterCodeFor("javascript"));
    }).catch((err) => setError(err.message));
  }, [slug]);

  useEffect(load, [load]);

  function changeLanguage(next: string) {
    setLanguage(next);
    const stored = localStorage.getItem(`devsphere:code:${slug}:${next}`);
    setCode(stored ?? starterCodeFor(next));
  }

  function changeCode(next: string) {
    setCode(next);
    if (slug) localStorage.setItem(`devsphere:code:${slug}:${language}`, next);
  }

  async function runSamples() {
    if (!data || running) return;
    setRunning(true);
    setError("");
    setVerdict(null);
    try {
      const cases = data.problem.testCases.slice(0, 3);
      const results = await Promise.all(cases.map(async (testCase) => {
        const response = await post<{ stdout: string; stderr: string; verdict: string; error: string | null }>("/api/execute", {
          code, language, input: testCase.input, timeout: 3000,
        });
        return {
          input: testCase.input,
          expected: testCase.expectedOutput,
          actual: response.stdout,
          pass: response.verdict === "OK" && response.stdout.trim() === testCase.expectedOutput.trim(),
          error: response.stderr || response.error || "",
        };
      }));
      setRunResults(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Run failed.");
    } finally {
      setRunning(false);
    }
  }

  async function submit() {
    if (!data || submitting) return;
    setSubmitting(true);
    setError("");
    setRunResults(null);
    try {
      const result = await post<VerdictResult>("/api/submissions", { problemId: data.problem.id, code, language, timeout: 3000 });
      setVerdict(result);
      const updated = await api<Detail>(`/api/problems/${slug}`);
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function addComment() {
    if (!comment.trim()) return;
    try {
      await post(`/api/problems/${slug}/discussions`, { body: comment });
      setComment("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Comment failed.");
    }
  }

  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <Spinner label="Loading problem…" />;

  const problem = data.problem;
  const acceptance = problem.totalSubmissions ? Math.round((problem.accepted / problem.totalSubmissions) * 100) : 0;
  const tabs = [
    { id: "description", label: "Description" },
    { id: "hints", label: `Hints (${problem.hints.length})` },
    { id: "editorial", label: "Editorial" },
    { id: "discussion", label: `Discussion (${data.discussions.length})` },
    { id: "submissions", label: `Submissions (${data.submissions.length})` },
  ] as const;

  return (
    <div className="animate-in space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/practice" className="mb-1 inline-flex items-center gap-1 text-xs text-fg-muted hover:text-brand-400"><ArrowLeft size={13} />Problem library</Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-fg-subtle">#{String(problem.number).padStart(3, "0")}</span>
            <h1 className="text-xl font-semibold tracking-tight">{problem.title}</h1>
            <Badge tone={tone(problem.difficulty)}>{problem.difficulty.charAt(0) + problem.difficulty.slice(1).toLowerCase()}</Badge>
            {problem.topics.slice(0, 3).map((item) => <Badge key={item} tone="violet">{item}</Badge>)}
          </div>
          <p className="mt-1 text-xs text-fg-muted">{problem.points} points · {acceptance}% acceptance · {problem.totalSubmissions} submissions</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={problem.prevSlug ? `/practice/${problem.prevSlug}` : "/practice"} className="btn-outline"><ChevronLeft size={14} />Prev</Link>
          <Link href={problem.nextSlug ? `/practice/${problem.nextSlug}` : "/practice"} className="btn-outline">Next<ChevronRight size={14} /></Link>
          <button className="btn-outline" onClick={() => setAiOpen(!aiOpen)}><Bot size={15} />AI hints</button>
          <button className="btn-outline" onClick={runSamples} disabled={running}>{running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}Run samples</button>
          <button className="btn-primary" onClick={submit} disabled={submitting}>{submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}Submit</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="panel flex h-[calc(100vh-190px)] min-h-[520px] flex-col overflow-hidden">
          <div className="flex h-10 shrink-0 overflow-x-auto border-b border-surface-line px-2">
            {tabs.map((item) => (
              <button key={item.id} onClick={() => setTab(item.id)} className={`shrink-0 border-b-2 px-3 text-xs ${tab === item.id ? "border-brand-500 text-brand-400" : "border-transparent text-fg-muted hover:text-fg"}`}>{item.label}</button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {tab === "description" && (
              <div className="space-y-5 text-sm leading-relaxed">
                <p className="whitespace-pre-wrap text-fg">{problem.statement}</p>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="green"><CheckCircle2 size={12} className="mr-1 inline" />{problem.accepted} accepted</Badge>
                  <Badge tone="violet">{acceptance}% acceptance</Badge>
                  <Badge>{problem.points} points</Badge>
                </div>
                {problem.topicProblems.length > 0 && (
                  <div className="rounded-lg border border-surface-line bg-surface-base p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">More in {problem.topics[0]}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {problem.topicProblems.map((item) => (
                        <Link key={item.slug} href={`/practice/${item.slug}`} className="flex items-center gap-2 rounded-md border border-surface-line px-2 py-1 text-xs hover:border-brand-500/40">
                          {item.solved && <CheckCircle2 size={12} className="text-emerald-400" />}
                          <span className={item.slug === problem.slug ? "text-brand-400" : ""}>{item.number}. {item.title}</span>
                          <Badge tone={tone(item.difficulty)}>{item.difficulty.charAt(0) + item.difficulty.slice(1).toLowerCase()}</Badge>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <h3 className="card-title">Examples</h3>
                  <div className="mt-2 space-y-2">
                    {problem.examples.map((example, index) => (
                      <div key={index} className="rounded-lg border border-surface-line bg-surface-base p-3 font-mono text-xs">
                        <p><span className="text-fg-subtle">Input:</span> {example.input || "(empty)"}</p>
                        <p><span className="text-fg-subtle">Output:</span> {example.output}</p>
                        {example.explanation && <p className="mt-2 text-fg-muted">{example.explanation}</p>}
                      </div>
                    ))}
                  </div>
                </div>
                {problem.inputFormat && <div><h3 className="card-title">Input format</h3><p className="mt-1 text-fg-muted">{problem.inputFormat}</p></div>}
                {problem.outputFormat && <div><h3 className="card-title">Output format</h3><p className="mt-1 text-fg-muted">{problem.outputFormat}</p></div>}
                {problem.constraints && <div><h3 className="card-title">Constraints</h3><p className="mt-1 font-mono text-xs text-fg-muted">{problem.constraints}</p></div>}
                <div className="rounded-lg border border-brand-500/20 bg-brand-500/5 p-3 text-xs text-fg-muted">
                  <Code2 size={15} className="mb-1 text-brand-400" />
                  Use <code className="mono text-brand-400">INPUT</code> and <code className="mono text-brand-400">print(...)</code> in JavaScript/TypeScript/Python. Other languages read from standard input and write to standard output.
                </div>
              </div>
            )}

            {tab === "hints" && (
              <div className="space-y-3">
                <p className="text-sm text-fg-muted">Hints are revealed gradually. Try to solve it before opening the next one.</p>
                {problem.hints.length === 0 && <p className="text-sm text-fg-muted">No hints are available for this problem.</p>}
                {problem.hints.map((hint, index) => (
                  <div key={index}>
                    {index < hintsShown ? (
                      <div className="flex gap-2 rounded-lg border border-accent-500/25 bg-accent-500/10 p-3 text-sm"><Lightbulb size={16} className="shrink-0 text-accent-400" />{hint}</div>
                    ) : (
                      <button className="btn-outline w-full" onClick={() => setHintsShown(index + 1)}>Reveal hint {index + 1}</button>
                    )}
                  </div>
                ))}
                <button className="btn-ghost w-full" onClick={() => setAiOpen(true)}><Bot size={15} />Ask the AI assistant for a progressive hint</button>
              </div>
            )}

            {tab === "editorial" && <div className="whitespace-pre-wrap text-sm leading-relaxed text-fg-muted">{problem.editorial || "No editorial available yet."}</div>}

            {tab === "discussion" && (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <textarea className="input min-h-16" placeholder="Share an approach or ask a question…" value={comment} onChange={(event) => setComment(event.target.value)} />
                  <button className="btn-primary self-end" onClick={addComment} disabled={!comment.trim()}><MessageSquare size={15} /></button>
                </div>
                {data.discussions.length === 0 && <p className="text-sm text-fg-muted">No discussion yet. Start the conversation.</p>}
                {data.discussions.map((item) => (
                  <div key={item.id} className="rounded-lg border border-surface-line p-3">
                    <div className="flex items-center gap-2 text-xs"><span className="font-medium">{item.author.name}</span><span className="text-fg-subtle">{relativeTime(item.createdAt)}</span></div>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-fg-muted">{item.body}</p>
                    <p className="mt-2 text-[11px] text-fg-subtle">{item._count.likes} likes · {item._count.comments} comments</p>
                  </div>
                ))}
              </div>
            )}

            {tab === "submissions" && (
              <div className="space-y-2">
                {data.submissions.length === 0 && <p className="text-sm text-fg-muted">You haven&apos;t submitted this problem yet.</p>}
                {data.submissions.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-line p-3 text-xs">
                    <div className="flex items-center gap-2">
                      {item.verdict === "ACCEPTED" ? <CheckCircle2 size={15} className="text-emerald-400" /> : <XCircle size={15} className="text-rose-400" />}
                      <Badge tone={verdictTone(item.verdict)}>{item.verdict.toLowerCase().replaceAll("_", " ")}</Badge>
                      <span className="text-fg-muted">{item.passed}/{item.total} tests</span>
                    </div>
                    <span className="text-fg-subtle">{item.language} · {relativeTime(item.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex h-[calc(100vh-190px)] min-h-[520px] flex-col gap-3">
          <div className="panel flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-10 shrink-0 items-center gap-2 border-b border-surface-line px-3">
              <select className="input w-auto py-1 text-xs" value={language} onChange={(event) => changeLanguage(event.target.value)}>
                {EXECUTABLE_LANGUAGES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <span className="text-[11px] text-fg-subtle">Solution editor · {problem.points} points</span>
              <span className="ml-auto text-[11px] text-fg-subtle">{code.length} chars</span>
            </div>
            <div className="min-h-0 flex-1">
              <MonacoPane value={code} language={language} onChange={changeCode} onSelectionChange={(value) => setSelection(value.text)} />
            </div>
          </div>

          <div className="panel max-h-64 shrink-0 overflow-y-auto p-4 text-xs">
            {!runResults && !verdict && <p className="text-fg-muted">Run sample tests or submit to see real execution results. Hidden test cases are never shown.</p>}
            {runResults && (
              <div className="space-y-2">
                <p className="font-semibold">Sample test results</p>
                {runResults.map((item, index) => (
                  <div key={index} className="rounded border border-surface-line p-2">
                    <div className="flex items-center justify-between"><span className="font-medium">Case {index + 1}</span><Badge tone={item.pass ? "green" : "red"}>{item.pass ? "passed" : "failed"}</Badge></div>
                    <p className="mt-1 font-mono text-fg-subtle">input: {item.input.replaceAll("\n", "\\n")}</p>
                    <p className="font-mono text-fg-subtle">expected: {item.expected.replaceAll("\n", "\\n")}</p>
                    <p className={`font-mono ${item.pass ? "text-fg-muted" : "text-rose-300"}`}>actual: {item.actual.replaceAll("\n", "\\n") || "(empty)"}</p>
                    {item.error && <pre className="mt-1 whitespace-pre-wrap text-amber-300">{item.error}</pre>}
                  </div>
                ))}
              </div>
            )}
            {verdict && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={verdictTone(verdict.verdict)} className="text-sm">{verdict.verdict.toLowerCase().replaceAll("_", " ")}</Badge>
                  <span>{verdict.passed}/{verdict.total} tests passed</span>
                  {verdict.runtimeMs !== null && <span className="flex items-center gap-1 text-fg-muted"><Clock3 size={12} />{verdict.runtimeMs} ms</span>}
                  {verdict.memoryKb !== null && <span className="text-fg-muted">{verdict.memoryKb} KB</span>}
                  {verdict.verdict === "ACCEPTED" && <Trophy size={15} className="text-amber-400" />}
                </div>
                {verdict.stderr && <pre className="whitespace-pre-wrap rounded border border-rose-500/20 bg-rose-500/5 p-2 text-rose-300">{verdict.stderr}</pre>}
                {verdict.failures.map((failure, index) => (
                  <div key={index} className="rounded border border-surface-line p-2">
                    <p className="font-medium">Case {failure.index} · {failure.verdict.toLowerCase().replaceAll("_", " ")}{failure.hidden ? " (hidden case)" : ""}</p>
                    {!failure.hidden && (
                      <div className="mt-1 font-mono text-fg-subtle">
                        <p>input: {failure.input?.replaceAll("\n", "\\n")}</p>
                        <p>expected: {failure.expected?.replaceAll("\n", "\\n")}</p>
                        <p>actual: {failure.actual?.replaceAll("\n", "\\n") || "(empty)"}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {aiOpen && (
        <div className="fixed inset-y-0 right-0 z-40 w-full max-w-sm shadow-2xl">
          <AiPanel
            practiceMode
            onClose={() => setAiOpen(false)}
            getContext={() => ({ code, selection, language })}
            onInsertCode={(snippet) => setCode((current) => current.includes(snippet) ? current : `${current}${current.endsWith("\n") ? "" : "\n"}\n${snippet}\n`)}
          />
        </div>
      )}
    </div>
  );
}
