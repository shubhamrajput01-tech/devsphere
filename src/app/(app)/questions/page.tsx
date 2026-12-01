"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Clock3,
  Filter, Loader2, MessageCircle, Radio, RefreshCw, Search, Sparkles, Trophy, Users,
} from "lucide-react";
import { api } from "@/lib/client-api";
import { Badge, EmptyState, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { UniversalQuestionCard, type UniversalQuestion } from "@/components/questions/universal-question-card";
import { cn, relativeTime } from "@/lib/utils";

type ProviderResult = { provider: string; key: string; status: string; count: number; message: string };
type ProviderStatus = {
  providers: { key: string; provider: string; enabled: boolean; configured: boolean; requiresKey?: boolean }[];
  sources: string[];
  cacheTtl: number;
};
type SearchResponse = {
  results: UniversalQuestion[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  facets: { subjects: string[]; languages: string[]; sources: string[]; questionTypes: string[] };
  providers: ProviderResult[];
  serverTime: number;
};
type FeedQuestion = {
  id: string; title: string; excerpt: string; level: string; topics: string[];
  points: number | null; source: string; author: string; href: string;
  createdAt: string | null; answers: number | null;
};
type Feed = { questions: FeedQuestion[]; total: number; serverTime: number };

type Mode = "universal" | "feed";

const LEVELS = ["ALL", "EASY", "MEDIUM", "HARD"];
const SOURCES = [
  ["ALL", "All sources"], ["INTERNAL", "DevSphere"], ["EXTERNAL", "External only"],
  ["GEEKSFORGEEKS", "GeeksforGeeks"], ["LEETCODE", "LeetCode"], ["HACKERRANK", "HackerRank"],
  ["CODEFORCES", "Codeforces"], ["CODECHEF", "CodeChef"], ["STACK_OVERFLOW", "Stack Overflow"],
  ["GITHUB", "GitHub"], ["W3SCHOOLS", "W3Schools"], ["MDN", "MDN Web Docs"],
  ["UNIVERSITY", "University / exam"], ["QUESTIONBANK", "Question bank"],
] as const;
const EXAMPLES = [
  "Write a C program to reverse a linked list",
  "Explain binary search trees",
  "Operating system deadlock questions",
  "Discrete mathematics previous year questions",
  "Java coding problems for beginners",
  "Digital electronics flip-flop questions",
];
const FEED_LEVELS = ["ALL", "EASY", "MEDIUM", "HARD", "COMMUNITY"];
const FEED_SOURCES = ["ALL", "PROBLEM", "STUDENT"];

function selectClass(value: string) {
  return cn("input h-9 py-1.5 text-xs", !value && "text-fg-subtle");
}

function withSelectedOption(values: string[], selected: string) {
  return selected && !values.includes(selected) ? [selected, ...values] : values;
}

export default function QuestionsPage() {
  const [mode, setMode] = useState<Mode>("universal");
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState("ALL");
  const [subject, setSubject] = useState("");
  const [language, setLanguage] = useState("");
  const [source, setSource] = useState("ALL");
  const [university, setUniversity] = useState("");
  const [questionType, setQuestionType] = useState("");
  const [sort, setSort] = useState("relevance");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");

  const [feedLevel, setFeedLevel] = useState("ALL");
  const [feedSource, setFeedSource] = useState("ALL");
  const [feedTopic, setFeedTopic] = useState("");
  const [feedData, setFeedData] = useState<Feed | null>(null);
  const [feedError, setFeedError] = useState("");
  const [feedLoading, setFeedLoading] = useState(false);

  const requestId = useRef(0);
  const feedRequestId = useRef(0);
  const debounceTimer = useRef<number | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const urlApplied = useRef(false);

  useEffect(() => {
    if (urlApplied.current) return;
    urlApplied.current = true;
    const params = new URLSearchParams(window.location.search);
    const value = (name: string, fallback: string) => params.get(name) ?? fallback;
    setMode(value("mode", "universal") === "feed" ? "feed" : "universal");
    setQuery(value("q", ""));
    setDifficulty(value("difficulty", "ALL").toUpperCase());
    setSubject(value("subject", ""));
    setLanguage(value("language", ""));
    setSource(value("source", "ALL").toUpperCase());
    setUniversity(value("university", ""));
    setQuestionType(value("type", ""));
    setSort(value("sort", "relevance"));
    setFeedLevel(value("level", "ALL").toUpperCase());
    setFeedSource((params.get("feedSource") ?? params.get("source") ?? "ALL").toUpperCase());
    setFeedTopic(value("topic", ""));
  }, []);

  const resetPage = useCallback(() => setPage(1), []);

  const cancelDebounce = useCallback(() => {
    if (debounceTimer.current !== null) {
      window.clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  }, []);

  const runUniversal = useCallback(async (nextQuery: string, nextPage: number) => {
    const trimmed = nextQuery.trim();
    const id = ++requestId.current;
    cancelDebounce();

    if (!trimmed) {
      setLoading(false);
      setError("");
      setData(null);
      setSearchedQuery("");
      return;
    }

    setError("");
    setData(null);
    setSearchedQuery("");
    setLoading(true);

    try {
      const result = await api<SearchResponse>("/api/questions/search", {
        method: "POST",
        body: JSON.stringify({
          query: trimmed, subject, difficulty, language, source, university, questionType, sort, page: nextPage, pageSize: 12,
        }),
      });
      if (id !== requestId.current) return;
      setData(result);
      setSearchedQuery(trimmed);
    } catch (err) {
      if (id !== requestId.current) return;
      setData(null);
      setSearchedQuery("");
      setError(err instanceof Error ? err.message : "Could not search questions.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [cancelDebounce, subject, difficulty, language, source, university, questionType, sort]);

  useEffect(() => {
    if (mode !== "universal") return;
    const timer = window.setTimeout(() => {
      debounceTimer.current = null;
      void runUniversal(query, 1);
    }, query.trim() ? 350 : 0);
    debounceTimer.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (debounceTimer.current === timer) debounceTimer.current = null;
    };
  }, [mode, query, runUniversal]);

  useEffect(() => {
    api<ProviderStatus>("/api/questions/search/status").then(setStatus).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (mode !== "universal" || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      api<string[]>(`/api/questions/suggestions?q=${encodeURIComponent(query)}&limit=8`)
        .then(setSuggestions)
        .catch(() => setSuggestions([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [mode, query]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) setSuggestionsOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const loadFeed = useCallback(async () => {
    const id = ++feedRequestId.current;
    const params = new URLSearchParams({ q: query, level: feedLevel, source: feedSource, topic: feedTopic, limit: "30" });
    setFeedLoading(true);
    setFeedError("");
    try {
      const feed = await api<Feed>(`/api/questions?${params}`);
      if (id !== feedRequestId.current) return;
      setFeedData(feed);
    } catch (err) {
      if (id === feedRequestId.current) setFeedError(err instanceof Error ? err.message : "Could not load the DevSphere feed.");
    } finally {
      if (id === feedRequestId.current) setFeedLoading(false);
    }
  }, [query, feedLevel, feedSource, feedTopic]);

  const searchAtPage = useCallback((nextPage: number) => {
    setPage(nextPage);
    void runUniversal(query, nextPage);
  }, [query, runUniversal]);

  const submitSearch = useCallback(() => {
    setSuggestionsOpen(false);
    if (mode === "feed") {
      void loadFeed();
      return;
    }
    searchAtPage(1);
  }, [loadFeed, mode, searchAtPage]);

  useEffect(() => {
    if (mode !== "feed") return;
    void loadFeed();
    const interval = window.setInterval(() => void loadFeed(), 7000);
    return () => window.clearInterval(interval);
  }, [mode, loadFeed]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (mode === "feed") params.set("mode", "feed");
    if (difficulty !== "ALL") params.set("difficulty", difficulty);
    if (subject) params.set("subject", subject);
    if (language) params.set("language", language);
    if (source !== "ALL") params.set("source", source);
    if (university) params.set("university", university);
    if (questionType) params.set("type", questionType);
    if (sort !== "relevance") params.set("sort", sort);
    if (feedLevel !== "ALL") params.set("level", feedLevel);
    if (feedSource !== "ALL") params.set("feedSource", feedSource);
    if (feedTopic) params.set("topic", feedTopic);
    const suffix = params.toString();
    window.history.replaceState(null, "", `/questions${suffix ? `?${suffix}` : ""}`);
  }, [mode, query, difficulty, subject, language, source, university, questionType, sort, feedLevel, feedSource, feedTopic]);

  const normalizedQuery = query.trim();
  const facets = data?.facets;
  const sourceOptions = useMemo(() => {
    const values: { value: string; label: string }[] = [...SOURCES.map(([value, label]) => ({ value, label }))];
    for (const name of status?.sources ?? []) {
      const upper = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
      if (!values.some((item) => item.value === upper)) values.push({ value: upper, label: name });
    }
    if (source !== "ALL" && !values.some((item) => item.value === source)) {
      values.unshift({ value: source, label: source.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase()) });
    }
    return values;
  }, [status, source]);
  const subjectOptions = useMemo(() => withSelectedOption((facets?.subjects ?? []).slice(0, 30), subject), [facets, subject]);
  const languageOptions = useMemo(() => withSelectedOption((facets?.languages ?? []).slice(0, 30), language), [facets, language]);
  const typeOptions = useMemo(() => withSelectedOption((facets?.questionTypes ?? []).slice(0, 30), questionType), [facets, questionType]);

  const activeProviders = (data?.providers ?? []).filter((item) => item.status === "ok" && item.count > 0);
  const providerSummary = activeProviders.length
    ? `${activeProviders.slice(0, 2).map((item) => `${item.provider} ${item.count}`).join(" · ")}${activeProviders.length > 2 ? ` · +${activeProviders.length - 2}` : ""}`
    : "DevSphere database only";
  const webFallbackMissing = (data?.providers ?? []).some((item) => item.key === "web" && (item.status === "not-configured" || /api[_ -]?key/i.test(item.message)))
    || Boolean(status?.providers.some((item) => item.key === "web" && item.requiresKey && !item.configured));
  const hasStaleQuery = Boolean(searchedQuery && normalizedQuery && normalizedQuery !== searchedQuery && !loading && !error && data);
  const total = data?.total ?? 0;

  const view: "error" | "idle" | "loading" | "empty" | "results" = error
    ? "error"
    : !normalizedQuery
      ? "idle"
      : loading
        ? "loading"
        : !data || data.total === 0 || data.results.length === 0
          ? "empty"
          : "results";

  const statusSummary = error
    ? "Search failed — see details below"
    : !normalizedQuery
      ? "Type a query to explore questions"
      : loading
        ? `Searching “${normalizedQuery}”…`
        : data
          ? `${data.total} ${data.total === 1 ? "result" : "results"} for “${searchedQuery || normalizedQuery}”`
          : "No results yet";

  const exampleChips = (
    <div className="flex max-w-2xl flex-wrap justify-center gap-1.5">
      {EXAMPLES.map((item) => (
        <button key={item} className="chip text-[10px]" onClick={() => { setQuery(item); setPage(1); }}>{item}</button>
      ))}
    </div>
  );

  return (
    <div className="animate-in space-y-4">
      <PageHeader
        title="Question Explorer"
        subtitle="Search DevSphere and the open web for questions from any subject, platform or university."
        actions={
          <div className="flex items-center gap-2">
            <Link className="btn-outline" href="/help"><Sparkles size={15} />Ask a question</Link>
          </div>
        }
      />

      <div className="flex flex-wrap gap-1.5">
        <button
          className={cn("chip text-[11px]", mode === "universal" && "border-brand-500/50 bg-brand-500/15 text-brand-400")}
          onClick={() => setMode("universal")}
        >
          <Search size={12} />Universal search
        </button>
        <button
          className={cn("chip text-[11px]", mode === "feed" && "border-brand-500/50 bg-brand-500/15 text-brand-400")}
          onClick={() => setMode("feed")}
        >
          <Radio size={12} className="text-emerald-400" />DevSphere live feed
        </button>
      </div>

      <section className="panel p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div ref={searchRef} className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
            <input
              autoFocus
              className="input h-10 pl-9 pr-9 text-sm"
              placeholder="Search any question: programming, maths, science, university exams…"
              value={query}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                setSuggestionsOpen(true);
                if (!next.trim()) {
                  cancelDebounce();
                  requestId.current += 1;
                  setLoading(false);
                  setError("");
                  setData(null);
                  setSearchedQuery("");
                  setPage(1);
                }
              }}
              onFocus={() => setSuggestionsOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); submitSearch(); }
              }}
            />
            {loading && mode === "universal" && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-brand-400" />}
            {suggestionsOpen && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-surface-line bg-surface-panel shadow-xl">
                {suggestions.map((item) => (
                  <button
                    key={item}
                    className="block w-full px-3 py-2 text-left text-xs text-fg-muted hover:bg-surface-hover hover:text-fg"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { setQuery(item); setSuggestionsOpen(false); setPage(1); }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="btn-primary h-10 shrink-0 px-4 text-xs" onClick={submitSearch} disabled={!query.trim()}>
            <Search size={14} />Search
          </button>
        </div>

        {mode === "universal" ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-[11px] text-fg-subtle"><Filter size={12} />Difficulty</span>
              {LEVELS.map((item) => (
                <button key={item} onClick={() => { setDifficulty(item); resetPage(); }} className={cn("chip text-[10px]", difficulty === item && "border-brand-500/50 bg-brand-500/15 text-brand-400")}>{item.toLowerCase()}</button>
              ))}
              <select className={selectClass(subject)} value={subject} onChange={(event) => { setSubject(event.target.value); resetPage(); }}>
                <option value="">All subjects</option>
                {subjectOptions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <select className={selectClass(language)} value={language} onChange={(event) => { setLanguage(event.target.value); resetPage(); }}>
                <option value="">All languages</option>
                {languageOptions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <select className={selectClass(source)} value={source} onChange={(event) => { setSource(event.target.value); resetPage(); }}>
                {sourceOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <select className={selectClass(questionType)} value={questionType} onChange={(event) => { setQuestionType(event.target.value); resetPage(); }}>
                <option value="">All question types</option>
                {typeOptions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <input className="input h-9 w-40 py-1.5 text-xs" placeholder="University or exam" value={university} onChange={(event) => { setUniversity(event.target.value); resetPage(); }} />
              <select className={selectClass(sort)} value={sort} onChange={(event) => { setSort(event.target.value); resetPage(); }}>
                <option value="relevance">Sort: relevance</option>
                <option value="difficulty">Sort: difficulty</option>
                <option value="newest">Sort: newest</option>
              </select>
            </div>
          </>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-[11px] text-fg-subtle"><Filter size={12} />Level</span>
              {FEED_LEVELS.map((item) => (
                <button key={item} onClick={() => setFeedLevel(item)} className={cn("chip text-[10px]", feedLevel === item && "border-brand-500/50 bg-brand-500/15 text-brand-400")}>{item.toLowerCase()}</button>
              ))}
              <span className="ml-1 flex items-center gap-1 text-[11px] text-fg-subtle">Source</span>
              {FEED_SOURCES.map((item) => (
                <button key={item} onClick={() => setFeedSource(item)} className={cn("chip text-[10px]", feedSource === item && "border-brand-500/50 bg-brand-500/15 text-brand-400")}>{item === "PROBLEM" ? "curated" : item === "STUDENT" ? "students" : item.toLowerCase()}</button>
              ))}
            </div>
            {feedTopic && (
              <div className="mt-2 text-[11px] text-fg-muted">Topic: <span className="font-semibold text-brand-400">{feedTopic}</span></div>
            )}
          </>
        )}
      </section>

      {mode === "universal" ? (
        <>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] leading-5 text-fg-subtle">
            <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", error ? "bg-rose-400" : loading ? "animate-pulse bg-brand-400" : data ? "bg-emerald-400" : "bg-fg-subtle")} />
            <span>{statusSummary}</span>
            {!error && !loading && data && (
              <>
                <span aria-hidden="true">·</span>
                <span>{providerSummary}</span>
                {hasStaleQuery && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300">Showing results for “{searchedQuery}”</span>
                  </>
                )}
                {webFallbackMissing && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Web fallback isn’t configured; DevSphere results only</span>
                  </>
                )}
              </>
            )}
          </p>

          {view === "error" && <ErrorBanner message={error} onRetry={() => searchAtPage(1)} />}

          {view === "idle" && (
            <EmptyState
              icon={<Search size={24} />}
              title="Type a query to explore questions"
              description="Search by topic, platform, language or exam. Try one of these to get started."
              action={exampleChips}
            />
          )}

          {view === "loading" && <Spinner label={`Searching “${normalizedQuery}”…`} />}

          {view === "empty" && (
            <EmptyState
              icon={<Search size={24} />}
              title="No matching questions found"
              description={webFallbackMissing ? "Try a broader phrase. Web fallback isn’t configured, so only DevSphere results are available." : "Try a broader phrase or one of these searches. External sources are queried automatically."}
              action={exampleChips}
            />
          )}

          {view === "results" && (
            <>
              <div className="grid gap-2.5 md:grid-cols-2">
                {(data?.results ?? []).map((item) => <UniversalQuestionCard key={item.id} result={item} />)}
              </div>
              {(data?.pageCount ?? 1) > 1 && (
                <div className="flex items-center justify-center gap-3 py-1.5">
                  <button className="btn-outline px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => { searchAtPage(page - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}><ArrowLeft size={13} />Previous</button>
                  <span className="text-xs text-fg-muted">Page {page} of {data?.pageCount}</span>
                  <button className="btn-outline px-3 py-1.5 text-xs" disabled={page >= (data?.pageCount ?? 1)} onClick={() => { searchAtPage(page + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Next<ArrowRight size={13} /></button>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-fg-muted">
            <p><span className="font-semibold text-fg">{feedData?.questions.length ?? 0}</span> live DevSphere questions{feedLoading && " · refreshing…"}</p>
            <button className="btn-ghost px-2 py-1 text-[11px]" onClick={() => void loadFeed()} disabled={feedLoading}>
              {feedLoading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}{feedLoading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {feedError && <ErrorBanner message={feedError} onRetry={() => void loadFeed()} />}
          {feedError && !feedData && (
            <EmptyState icon={<Radio size={24} />} title="Feed unavailable" description="The live feed could not be loaded. Retry above to try again." />
          )}
          {!feedError && feedLoading && !feedData && <Spinner label="Loading DevSphere questions…" />}
          {!feedError && !feedLoading && (!feedData || feedData.questions.length === 0) && (
            <EmptyState icon={<Search size={24} />} title="No questions found" description="Try a broader term, another level or switch the source to students." />
          )}
          {feedData && feedData.questions.length > 0 && (
            <div className="grid gap-2.5 md:grid-cols-2">
              {feedData.questions.map((item) => (
                <Link key={item.id} href={item.href} className="group rounded-2xl border border-surface-line bg-surface-panel/70 p-4 transition hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-glow">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={item.level === "EASY" ? "green" : item.level === "MEDIUM" ? "yellow" : item.level === "HARD" ? "red" : "violet"}>{item.level.toLowerCase()}</Badge>
                    <Badge tone="blue">{item.source === "Curated problem" ? <BookOpen size={10} /> : <Users size={10} />}{item.source}</Badge>
                    {item.points !== null && <span className="flex items-center gap-1 text-[11px] text-fg-subtle"><Trophy size={11} />{item.points} pts</span>}
                    {item.answers !== null && <span className="flex items-center gap-1 text-[11px] text-fg-subtle"><MessageCircle size={11} />{item.answers} answers</span>}
                  </div>
                  <h3 className="mt-2.5 flex items-start justify-between gap-2 text-sm font-semibold text-fg group-hover:text-brand-400"><span className="line-clamp-2">{item.title}</span><ArrowUpRight size={15} className="mt-0.5 shrink-0 text-fg-subtle" /></h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-fg-muted">{item.excerpt}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">{item.topics.slice(0, 3).map((tag) => <Badge key={tag}>{tag}</Badge>)}</div>
                  <div className="mt-2.5 flex items-center gap-1.5 border-t border-surface-line pt-2 text-[10px] text-fg-subtle"><Clock3 size={11} />{item.createdAt ? relativeTime(item.createdAt) : "recent"} · by {item.author}</div>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
