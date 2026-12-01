"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Check, Clipboard, Code2, Loader2, Plus, RotateCcw, Send, Settings2, Sparkles, Square, X } from "lucide-react";
import { api, post } from "@/lib/client-api";
import { MarkdownMessage } from "@/components/ai/markdown-message";
import { useAiChat } from "@/components/ai/use-ai-chat";
import { Modal } from "@/components/ui";
import { cn } from "@/lib/utils";

type AiConfig = {
  provider: string; model: string; configured: boolean; webLookup: boolean;
  apiKeySet: boolean; apiKeyMasked: string; baseUrl: string;
};

const MODES = [
  { id: "ASK", label: "Ask" },
  { id: "EXPLAIN", label: "Explain" },
  { id: "DEBUG", label: "Debug" },
  { id: "REVIEW", label: "Review" },
  { id: "CONCEPT", label: "Concept" },
  { id: "GENERATE", label: "Generate" },
  { id: "EDGE_CASES", label: "Edge cases" },
  { id: "HINT", label: "Hint" },
];

function codeFromAnswer(answer: string): string {
  return answer.match(/```(?:[a-z0-9+#-]*)\n([\s\S]*?)```/i)?.[1]?.trim() ?? "";
}

export function AiPanel({
  onClose,
  getContext,
  practiceMode = false,
  onInsertCode,
}: {
  onClose: () => void;
  getContext: () => { code: string; selection: string; language: string };
  practiceMode?: boolean;
  onInsertCode?: (code: string) => void;
}) {
  const [question, setQuestion] = useState("");
  const [hintLevel, setHintLevel] = useState(1);
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState("");
  const [canManageConfig, setCanManageConfig] = useState(false);
  const [baseUrlDraft, setBaseUrlDraft] = useState("https://api.openai.com/v1");
  const [modelDraft, setModelDraft] = useState("gpt-4o-mini");
  const [copied, setCopied] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const context = useCallback(() => ({ ...getContext(), hintLevel }), [getContext, hintLevel]);
  const chat = useAiChat({ kind: "assistant", defaultMode: practiceMode ? "HINT" : "ASK", getContext: context });

  async function loadAiInfo() {
    try {
      const value = await api<AiConfig>("/api/ai/config");
      setConfig(value);
      setBaseUrlDraft(value.baseUrl);
      setModelDraft(value.model);
    } catch {
      setConfig(null);
    }
  }

  useEffect(() => {
    void loadAiInfo();
  }, []);

  useEffect(() => {
    api<{ user: { role: string } | null }>("/api/auth/me")
      .then((me) => setCanManageConfig(me.user?.role === "ADMIN" || me.user?.role === "RECRUITER"))
      .catch(() => setCanManageConfig(false));
  }, []);

  useEffect(() => {
    if (!canManageConfig) setConfigOpen(false);
  }, [canManageConfig]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat.messages, chat.busy]);

  async function copyMessage(index: number, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(index);
      window.setTimeout(() => setCopied(null), 1200);
    } catch {
      chat.setError("Copy is unavailable in this browser.");
    }
  }

  async function saveConfig() {
    if (!canManageConfig) return;
    setConfigSaving(true);
    setConfigError("");
    try {
      const saved = await post<AiConfig>("/api/ai/config", { baseUrl: baseUrlDraft, model: modelDraft });
      setConfig(saved);
      setConfigOpen(false);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : "Could not save AI settings.");
    } finally {
      setConfigSaving(false);
    }
  }

  const quickPrompts = practiceMode
    ? ["Give me a hint", "Explain the approach", "What edge cases should I test?"]
    : ["Explain this code", "Find bugs", "Improve this code", "Give me an example"];

  const activeProvider = chat.provider || config?.provider || "local-guide";
  const providerLabel = config?.configured
    ? `${activeProvider} · ${config.model}`
    : "Local assistant · add a backend API key for model answers";

  return (
    <div className="flex h-full w-full flex-col border-l border-surface-line bg-surface-panel">
      <div className="flex h-11 items-center justify-between border-b border-surface-line px-3">
        <div className="flex items-center gap-2 text-sm font-medium"><Bot size={16} className="text-accent-400" />AI Assistant</div>
        <div className="flex items-center gap-1">
          <button className="btn-ghost h-7 w-7 px-0" onClick={chat.newChat} aria-label="New chat" title="New chat"><Plus size={15} /></button>
          {canManageConfig && <button className="btn-ghost h-7 w-7 px-0" onClick={() => setConfigOpen(true)} aria-label="AI settings" title="AI settings"><Settings2 size={15} /></button>}
          <button className="btn-ghost h-7 w-7 px-0" onClick={onClose} aria-label="Close assistant"><X size={15} /></button>
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-surface-line px-3 py-1 text-[10px] text-fg-subtle">
        <span className={cn("h-1.5 w-1.5 rounded-full", config?.configured ? "bg-emerald-400" : "bg-amber-400")} />
        <span className="truncate">{providerLabel}</span>
      </div>

      <div className="border-b border-surface-line px-3 py-2">
        <div className="flex flex-wrap gap-1">
          {MODES.map((item) => (
            <button
              key={item.id}
              onClick={() => chat.setMode(item.id)}
              className={cn("rounded-md px-2 py-1 text-[11px] transition-colors", chat.mode === item.id ? "bg-brand-500/15 text-brand-400" : "text-fg-muted hover:bg-surface-hover")}
            >
              {item.label}
            </button>
          ))}
        </div>
        {chat.mode === "HINT" && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-fg-muted">
            Hint level
            {[1, 2, 3].map((level) => (
              <button key={level} onClick={() => setHintLevel(level)} className={cn("h-6 w-6 rounded border text-xs", hintLevel === level ? "border-brand-500 text-brand-400" : "border-surface-line")}>{level}</button>
            ))}
          </div>
        )}
        {chat.conversations.length > 0 && (
          <div className="mt-2 flex gap-1 overflow-x-auto pb-1">
            {chat.conversations.map((conversation) => (
              <button
                key={conversation.id}
                onClick={() => void chat.openConversation(conversation.id)}
                className={cn("shrink-0 truncate rounded-full border px-2 py-0.5 text-[10px]", chat.conversationId === conversation.id ? "border-brand-500/40 bg-brand-500/10 text-brand-400" : "border-surface-line text-fg-subtle")}
              >
                {conversation.title}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {chat.messages.length === 0 && (
          <div className="space-y-3 rounded-lg border border-dashed border-surface-line p-4 text-center text-xs text-fg-muted">
            <Sparkles size={20} className="mx-auto text-accent-400" />
            <p>Ask anything — general questions, concepts, debugging, code examples or help with the selected snippet.</p>
            <div className="flex flex-wrap justify-center gap-1">
              {quickPrompts.map((prompt) => (
                <button key={prompt} onClick={() => void chat.send(prompt)} className="rounded-full border border-surface-line px-2 py-1 text-[10px] hover:bg-surface-hover">{prompt}</button>
              ))}
            </div>
          </div>
        )}
        {chat.messages.map((message, index) => {
          const snippet = message.role === "assistant" ? codeFromAnswer(message.content) : "";
          return (
            <div key={index} className={cn("rounded-lg px-3 py-2 text-sm leading-relaxed", message.role === "user" ? "bg-brand-500/10 text-fg" : "bg-surface-raised text-fg-muted")}>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">{message.role === "user" ? "You" : "Assistant"}</p>
                {message.role === "assistant" && message.content && (
                  <div className="flex items-center gap-1">
                    <button className="btn-ghost h-6 w-6 px-0" onClick={() => void copyMessage(index, message.content)} aria-label="Copy answer">
                      {copied === index ? <Check size={12} /> : <Clipboard size={12} />}
                    </button>
                    {snippet && onInsertCode && (
                      <button className="btn-ghost h-6 w-6 px-0" onClick={() => onInsertCode(snippet)} aria-label="Insert code" title="Insert code into active file"><Code2 size={12} /></button>
                    )}
                  </div>
                )}
              </div>
              {message.role === "user" ? (
                <p className="whitespace-pre-wrap">{message.content}</p>
              ) : (
                <>
                  <MarkdownMessage content={message.content} sources={message.sources} compact />
                  {message.streaming && <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-brand-400" />}
                </>
              )}
            </div>
          );
        })}
        {chat.messages.length > 0 && !chat.busy && (
          <button className="btn-ghost w-full justify-center text-xs" onClick={() => void chat.regenerate()}><RotateCcw size={13} />Regenerate last answer</button>
        )}
        {chat.error && <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2 text-xs text-rose-300">{chat.error}</p>}
        <div ref={endRef} />
      </div>

      <div className="border-t border-surface-line p-3">
        <div className="flex gap-2">
          <textarea
            className="input min-h-16 resize-none"
            placeholder={chat.mode === "HINT" ? "Ask for a hint…" : chat.mode === "ASK" ? "Ask anything…" : "Ask about your code…"}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (question.trim()) {
                  const text = question;
                  setQuestion("");
                  void chat.send(text);
                }
              }
            }}
          />
          {chat.busy ? (
            <button className="btn-outline self-end px-3" onClick={chat.stop} aria-label="Stop"><Square size={14} /></button>
          ) : (
            <button
              className="btn-primary self-end px-3"
              onClick={() => {
                if (!question.trim()) return;
                const text = question;
                setQuestion("");
                void chat.send(text);
              }}
              disabled={!question.trim()}
              aria-label="Send"
            >
              <Send size={15} />
            </button>
          )}
        </div>
        {chat.busy && <p className="mt-2 flex items-center gap-1.5 text-[10px] text-fg-muted"><Loader2 size={11} className="animate-spin" />Generating answer…</p>}
      </div>

      {canManageConfig && <Modal open={configOpen} onClose={() => setConfigOpen(false)} title="AI settings" width="max-w-md">
        <div className="space-y-4">
          <div className="rounded-lg border border-surface-line bg-surface-raised p-3 text-xs text-fg-muted">
            {config?.apiKeySet
              ? `Backend key active: ${config.apiKeyMasked}. Keys are never sent to the browser.`
              : "No backend API key configured. Set OPENAI_API_KEY in the backend .env for full model answers."}
          </div>
          <label className="block space-y-1 text-xs text-fg-muted">
            Base URL
            <input className="input" value={baseUrlDraft} onChange={(event) => setBaseUrlDraft(event.target.value)} />
          </label>
          <label className="block space-y-1 text-xs text-fg-muted">
            Model
            <input className="input" value={modelDraft} onChange={(event) => setModelDraft(event.target.value)} />
          </label>
          {configError && <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2 text-xs text-rose-300">{configError}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setConfigOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={() => void saveConfig()} disabled={configSaving || !baseUrlDraft.trim() || !modelDraft.trim()}>
              {configSaving ? "Saving…" : "Save settings"}
            </button>
          </div>
        </div>
      </Modal>}
    </div>
  );
}
