"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot, Clock3, Lightbulb, Loader2, MessageCircle, Plus,
  RefreshCw, RotateCcw, Send, Sparkles, Square, Trash2, User,
} from "lucide-react";
import { api, post } from "@/lib/client-api";
import { Avatar, Badge, Card, EmptyState, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";
import { MarkdownMessage } from "@/components/ai/markdown-message";
import { useAiChat } from "@/components/ai/use-ai-chat";

type Post = {
  id: string; body: string; type: string; createdAt: string;
  author: { name: string; avatarUrl: string | null };
  comments: { id: string; body: string; createdAt: string; author: { name: string; avatarUrl: string | null } }[];
  _count: { comments: number; likes: number };
};
type Status = {
  aiEnabled: boolean; configured: boolean; provider: string; model: string;
  guidelines: string[]; modes: string[];
};

const DEFAULT_GUIDELINES = [
  "Search first — someone may have solved the same problem already.",
  "Include the exact error message and the line that triggers it.",
  "Share a minimal snippet, not your whole project.",
  "State what you expected, what happened, and what you already tried.",
  "Never paste secrets, tokens or private data.",
];

const SUGGESTIONS = [
  "Why is my loop giving one extra iteration?",
  "Give me a hint for a two-pointer problem",
  "Explain this error without writing code",
];

export default function HelpPage() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [question, setQuestion] = useState("");
  const [context, setContext] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [focusId, setFocusId] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const getContext = useCallback(() => ({ context }), [context]);
  const chat = useAiChat({ kind: "study", defaultMode: "GUIDE", getContext });

  function load() {
    setError("");
    api<Post[]>("/api/posts").then((items) => setPosts(items.filter((item) => item.type === "question"))).catch((err) => setError(err.message));
  }

  useEffect(() => {
    load();
    api<Status>("/api/help/status").then(setStatus).catch(() => undefined);
    const interval = window.setInterval(load, 12000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages, chat.busy]);

  useEffect(() => {
    setFocusId(new URLSearchParams(window.location.search).get("focus") ?? "");
  }, []);

  useEffect(() => {
    if (!focusId || !posts) return;
    document.getElementById(`question-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusId, posts]);

  async function askCommunity() {
    if (!question.trim()) return;
    try {
      await post("/api/posts", { body: question.trim(), type: "question" });
      setQuestion("");
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not post your question."); }
  }

  async function reply(postId: string) {
    const body = replies[postId]?.trim();
    if (!body) return;
    try {
      await post(`/api/posts/${postId}/interactions`, { action: "COMMENT", body });
      setReplies((current) => ({ ...current, [postId]: "" }));
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not send your reply."); }
  }

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void chat.send(text);
  };

  const online = Boolean(status?.aiEnabled);
  const modes = status?.modes?.length ? status.modes : ["GUIDE", "DEBUG", "EXPLAIN", "REVIEW"];

  return (
    <div className="animate-in space-y-5">
      <PageHeader
        title="Student Help Desk"
        subtitle="Ask the community, get guided AI answers, and learn from every question."
        actions={<Badge tone={online ? "green" : "blue"}><span className={cn("h-1.5 w-1.5 rounded-full", online ? "animate-pulse bg-emerald-400" : "bg-brand-400")} />{online ? "AI online" : "Offline guidance"}</Badge>}
      />
      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <Card title="Ask the community" action={<MessageCircle size={16} className="text-brand-400" />}>
            <textarea
              className="input min-h-24"
              placeholder="What are you stuck on? Add the error, what you expected, and what you tried…"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-fg-subtle">Visible to every student · replies appear instantly</span>
              <button className="btn-primary" onClick={askCommunity} disabled={!question.trim()}><Send size={14} />Post question</button>
            </div>
          </Card>

          <Card title="Live student queries" action={<button className="btn-ghost px-2 py-1 text-xs" onClick={load}><RefreshCw size={13} />Refresh</button>}>
            {!posts ? <Spinner /> : posts.length === 0 ? (
              <EmptyState icon={<Lightbulb size={26} />} title="No questions yet" description="Be the first to ask — clear questions help everyone learn." />
            ) : (
              <div className="space-y-4">
                {posts.map((item) => (
                  <article key={item.id} id={`question-${item.id}`} className={cn("rounded-xl border border-surface-line bg-surface-base/40 p-4", focusId === item.id && "ring-2 ring-brand-400/60")}>
                    <div className="flex items-start gap-3">
                      <Avatar name={item.author.name} url={item.author.avatarUrl} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">{item.author.name}</span>
                          <span className="flex items-center gap-1 text-[11px] text-fg-subtle"><Clock3 size={11} />{relativeTime(item.createdAt)}</span>
                          <Badge tone="violet">question</Badge>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-fg">{item.body}</p>
                        {item.comments.length > 0 && (
                          <div className="mt-3 space-y-2 border-l-2 border-brand-500/30 pl-3">
                            {item.comments.map((comment) => (
                              <p key={comment.id} className="text-xs text-fg-muted"><span className="font-semibold text-fg">{comment.author.name}</span> {comment.body}</p>
                            ))}
                          </div>
                        )}
                        <div className="mt-3 flex gap-2">
                          <input
                            className="input py-1.5 text-xs"
                            placeholder="Help this student…"
                            value={replies[item.id] ?? ""}
                            onChange={(event) => setReplies((current) => ({ ...current, [item.id]: event.target.value }))}
                            onKeyDown={(event) => { if (event.key === "Enter") void reply(item.id); }}
                          />
                          <button className="btn-outline px-3 py-1.5 text-xs" onClick={() => reply(item.id)} disabled={!replies[item.id]?.trim()}>Reply</button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card
            className="lg:sticky lg:top-24"
            title="AI study partner"
            action={<button className="btn-ghost px-2 py-1 text-[11px]" onClick={chat.newChat}><Plus size={12} />New chat</button>}
          >
            <div className="flex items-center gap-2 rounded-xl border border-brand-500/20 bg-brand-500/[0.06] p-2.5 text-[11px] text-fg-muted">
              <Bot size={15} className="text-brand-400" />
              {online ? `Powered by ${status?.provider}${status?.model ? ` · ${status.model}` : ""}` : "Real-time guidance engine · add a backend API key for full AI"}
            </div>

            {chat.conversations.length > 0 && (
              <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                {chat.conversations.map((conversation) => (
                  <div key={conversation.id} className={cn(
                    "flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px]",
                    chat.conversationId === conversation.id ? "border-brand-500/40 bg-brand-500/10 text-brand-400" : "border-surface-line text-fg-muted",
                  )}>
                    <button className="max-w-36 truncate" onClick={() => void chat.openConversation(conversation.id)}>{conversation.title}</button>
                    <button onClick={() => void chat.deleteConversation(conversation.id)} aria-label="Delete chat"><Trash2 size={9} /></button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {modes.map((item) => (
                <button
                  key={item}
                  onClick={() => chat.setMode(item)}
                  className={cn("shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider", chat.mode === item ? "bg-brand-500 text-white" : "bg-surface-raised text-fg-muted hover:text-fg")}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="mt-3 h-72 space-y-3 overflow-y-auto rounded-xl border border-surface-line bg-surface-base/40 p-3">
              {chat.messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-fg-muted">
                  <Sparkles size={22} className="text-brand-400" />
                  Ask a question and your AI study partner will guide you step by step.
                </div>
              ) : chat.messages.map((message, index) => (
                <div key={index} className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}>
                  <div className={cn(
                    "max-w-[92%] rounded-2xl px-3 py-2 text-xs leading-relaxed",
                    message.role === "user" ? "rounded-br-sm bg-brand-500 text-white" : "rounded-bl-sm border border-surface-line bg-surface-panel text-fg",
                  )}>
                    {message.role === "user" ? (
                      <p className="whitespace-pre-wrap">{message.content}</p>
                    ) : (
                      <>
                        <MarkdownMessage content={message.content} sources={message.sources} compact />
                        {message.streaming && <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-brand-400" />}
                      </>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((item) => (
                  <button key={item} onClick={() => setDraft(item)} className="chip text-[10px] hover:border-brand-500/40 hover:text-brand-400">{item}</button>
                ))}
              </div>
              {chat.messages.length > 0 && (
                <button className="btn-ghost px-2 py-1 text-[10px]" onClick={() => void chat.regenerate()} disabled={chat.busy}><RotateCcw size={11} />Retry</button>
              )}
            </div>

            <input
              className="input mt-3"
              placeholder="Optional: paste the error or code context…"
              value={context}
              onChange={(event) => setContext(event.target.value)}
            />
            <div className="mt-2 flex gap-2">
              <input
                className="input"
                placeholder="Ask your question…"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") submit(); }}
              />
              {chat.busy ? (
                <button className="btn-outline px-3" onClick={chat.stop} aria-label="Stop"><Square size={14} /></button>
              ) : (
                <button className="btn-primary px-3" onClick={submit} disabled={!draft.trim()} aria-label="Send"><Sparkles size={15} /></button>
              )}
            </div>
            {chat.busy && <p className="mt-2 flex items-center gap-1.5 text-[11px] text-fg-muted"><Loader2 size={12} className="animate-spin" />Thinking…</p>}
            {chat.error && <p className="mt-2 rounded-lg border border-rose-500/25 bg-rose-500/10 p-2 text-[11px] text-rose-300">{chat.error}</p>}
          </Card>

          <Card title="Ask better questions">
            <details>
              <summary className="cursor-pointer text-xs font-semibold text-brand-400">Writing a good question</summary>
              <ol className="mt-3 space-y-2.5">
                {(status?.guidelines ?? DEFAULT_GUIDELINES).map((item, index) => (
                  <li key={item} className="flex gap-2.5 text-xs text-fg-muted">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/10 text-[10px] font-bold text-brand-400">{index + 1}</span>
                    {item}
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[11px] text-emerald-400">Be kind, specific and patient. Everyone was a beginner once.</p>
            </details>
            <Link href="/community" className="mt-3 inline-flex items-center gap-1 text-xs text-brand-400 hover:underline"><User size={12} />Meet more developers in the community</Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
