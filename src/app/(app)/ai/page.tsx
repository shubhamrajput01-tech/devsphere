"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Clock3, Loader2, Plus, RotateCcw, Send, Square, Trash2, User } from "lucide-react";
import { api } from "@/lib/client-api";
import { Badge, Card, EmptyState, ErrorBanner, PageHeader } from "@/components/ui";
import { cn, readEditorContext, relativeTime } from "@/lib/utils";
import { MarkdownMessage } from "@/components/ai/markdown-message";
import { useAiChat } from "@/components/ai/use-ai-chat";

type Status = { provider: string; model: string; configured: boolean; webLookup: boolean; answerStyles: string[] };

const STYLES = ["SHORT", "DETAILED", "STEP_BY_STEP", "CONVERSATIONAL"];
const SUGGESTIONS = [
  "Explain HTTP status codes with real examples",
  "What changed in JavaScript this week? Cite sources",
  "Compare SQL and NoSQL for a small startup",
  "Give me a step-by-step plan to learn system design",
];

export default function AiAnswerPage() {
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const chat = useAiChat({
    kind: "answers",
    defaultMode: "DETAILED",
    getContext: () => {
      const active = readEditorContext();
      if (!active) return {};
      return {
        language: active.language,
        context: `Active file: ${active.path}`,
        code: active.code,
      };
    },
  });

  useEffect(() => {
    api<Status>("/api/ai/status").then(setStatus).catch(() => undefined);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages, chat.busy]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void chat.send(text);
  };

  const styles = status?.answerStyles?.length ? status.answerStyles : STYLES;

  return (
    <div className="animate-in space-y-5">
      <PageHeader
        title="AI Answer Giver"
        subtitle="Ask anything. Get a direct, structured answer with live sources when the web is needed."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={status?.configured ? "green" : "blue"}>
              <span className={cn("h-1.5 w-1.5 rounded-full", status?.configured ? "bg-emerald-400" : "bg-brand-400")} />
              {status?.configured ? `${status.provider} · ${status.model}${status.webLookup ? " · web" : ""}` : "Offline guidance"}
            </Badge>
            <button className="btn-outline" onClick={chat.newChat}><Plus size={14} />New chat</button>
          </div>
        }
      />
      {chat.error && <ErrorBanner message={chat.error} onRetry={() => chat.setError("")} />}

      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card title="Conversations" subtitle="Your chats stay private to your account." className="lg:sticky lg:top-24">
          <button className="btn-outline mb-3 w-full justify-center" onClick={chat.newChat}><Plus size={14} />Start a new chat</button>
          {chat.conversations.length === 0 ? (
            <p className="rounded-lg border border-dashed border-surface-line p-4 text-center text-xs text-fg-muted">No saved chats yet.</p>
          ) : (
            <div className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
              {chat.conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={cn(
                    "group flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs",
                    chat.conversationId === conversation.id ? "border-brand-500/40 bg-brand-500/10" : "border-surface-line hover:bg-surface-hover",
                  )}
                >
                  <button className="min-w-0 flex-1 text-left" onClick={() => void chat.openConversation(conversation.id)}>
                    <span className="block truncate font-medium text-fg">{conversation.title}</span>
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] text-fg-subtle"><Clock3 size={10} />{relativeTime(conversation.updatedAt)}</span>
                  </button>
                  <button className="btn-ghost h-6 w-6 px-0 text-fg-subtle hover:text-rose-400" onClick={() => void chat.deleteConversation(conversation.id)} aria-label="Delete chat"><Trash2 size={11} /></button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="min-w-0" title="Ask DevSphere AI">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {styles.map((style) => (
              <button
                key={style}
                onClick={() => chat.setMode(style)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider",
                  chat.mode === style ? "bg-brand-500 text-white" : "bg-surface-raised text-fg-muted hover:text-fg",
                )}
              >
                {style.replaceAll("_", " ").toLowerCase()}
              </button>
            ))}
          </div>

          <div className="h-[58vh] space-y-4 overflow-y-auto rounded-xl border border-surface-line bg-surface-base/40 p-4">
            {chat.messages.length === 0 ? (
              <EmptyState
                icon={<Bot size={26} />}
                title="What do you want to know?"
                description="Ask for explanations, comparisons, current information, examples or a focused answer."
                action={
                  <div className="flex max-w-xl flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button key={suggestion} onClick={() => void chat.send(suggestion)} className="chip text-[10px] hover:border-brand-500/40 hover:text-brand-400">{suggestion}</button>
                    ))}
                  </div>
                }
              />
            ) : (
              chat.messages.map((message, index) => (
                <div key={index} className={cn("flex gap-2", message.role === "user" ? "justify-end" : "justify-start")}>
                  {message.role === "assistant" && <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-400"><Bot size={13} /></span>}
                  <div className={cn(
                    "max-w-[85%] rounded-2xl px-3 py-2",
                    message.role === "user" ? "rounded-br-sm bg-brand-500 text-white" : "rounded-bl-sm border border-surface-line bg-surface-panel text-fg",
                  )}>
                    {message.role === "user" ? (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
                    ) : (
                      <>
                        <MarkdownMessage content={message.content} sources={message.sources} />
                        {message.streaming && <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-brand-400" />}
                      </>
                    )}
                  </div>
                  {message.role === "user" && <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-fg-subtle"><User size={13} /></span>}
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {chat.messages.length > 0 && (
            <div className="mt-2 flex justify-end">
              <button className="btn-ghost px-2 py-1 text-[10px]" onClick={() => void chat.regenerate()} disabled={chat.busy}><RotateCcw size={11} />Regenerate</button>
            </div>
          )}

          <div className="mt-3 flex gap-2">
            <textarea
              className="input min-h-16 resize-none"
              placeholder="Ask anything…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
            <div className="flex shrink-0 flex-col gap-1.5">
              {chat.busy ? (
                <button className="btn-outline px-3" onClick={chat.stop} aria-label="Stop"><Square size={14} />Stop</button>
              ) : (
                <button className="btn-primary px-3" onClick={submit} disabled={!draft.trim()} aria-label="Send"><Send size={14} />Send</button>
              )}
            </div>
          </div>
          {chat.busy && <p className="mt-2 flex items-center gap-1.5 text-[11px] text-fg-muted"><Loader2 size={12} className="animate-spin" />Thinking…</p>}
        </Card>
      </div>
    </div>
  );
}
