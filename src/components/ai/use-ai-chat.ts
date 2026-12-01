"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";

export type AiSource = { title: string; url: string; snippet?: string };
export type AiChatMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: AiSource[];
  streaming?: boolean;
};
export type AiConversation = {
  id: string;
  kind: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};
type ConversationDetail = { conversation: AiConversation; messages: AiChatMessage[] };

export function useAiChat({
  kind,
  defaultMode,
  getContext,
}: {
  kind: "assistant" | "answers" | "study";
  defaultMode: string;
  getContext?: () => Record<string, unknown>;
}) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [mode, setMode] = useState(defaultMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const items = await api<AiConversation[]>(`/api/ai/conversations?kind=${kind}&limit=40`);
      setConversations(items);
    } catch {
      setConversations([]);
    }
  }, [kind]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openConversation = useCallback(async (id: string) => {
    if (busy) return;
    setError("");
    try {
      const detail = await api<ConversationDetail>(`/api/ai/conversations/${encodeURIComponent(id)}`);
      setConversationId(id);
      setMessages(detail.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that conversation.");
    }
  }, [busy]);

  const newChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setConversationId("");
    setMessages([]);
    setBusy(false);
    setError("");
    setProvider("");
  }, []);

  const deleteConversation = useCallback(async (id: string) => {
    try {
      await api(`/api/ai/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (conversationId === id) newChat();
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete that conversation.");
    }
  }, [conversationId, loadConversations, newChat]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMessages((current) => current.map((message) => message.streaming ? { ...message, streaming: false } : message));
  }, []);

  const run = useCallback(async (prompt: string, history: AiChatMessage[], assistantIndex: number) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");

    try {
      const payload = {
        feature: kind,
        mode,
        question: prompt,
        conversationId,
        history: history.slice(-12).map((message) => ({ role: message.role, content: message.content })),
        webSearch: "auto",
        ...(getContext?.() ?? {}),
      };
      const response = await fetch("/api/ai/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const detail = await response.text();
        let message = "Could not reach DevSphere AI.";
        try {
          const parsed = JSON.parse(detail) as { error?: { message?: string } };
          message = parsed.error?.message ?? message;
        } catch {
          undefined;
        }
        throw new Error(message);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let received = false;

      const frame = (text: string) => {
        const event = text.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim();
        const dataLine = text.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
        if (!dataLine) return;
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          return;
        }
        if (event === "token" && typeof data.text === "string") {
          received = true;
          const textValue = data.text;
          setMessages((current) => current.map((message, index) => index === assistantIndex
            ? { ...message, content: message.content + textValue }
            : message));
        }
        if (event === "sources" && Array.isArray(data.sources)) {
          const sources = data.sources as AiSource[];
          setMessages((current) => current.map((message, index) => index === assistantIndex
            ? { ...message, sources }
            : message));
        }
        if (event === "done") {
          if (typeof data.provider === "string") setProvider(data.provider);
          if (typeof data.conversationId === "string") setConversationId(data.conversationId);
          void loadConversations();
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          frame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");
        }
        if (done) break;
      }
      if (buffer.trim()) frame(buffer);
      if (!received) throw new Error("The AI returned an empty response.");
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "The AI request failed.");
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setMessages((current) => current.map((message) => message.streaming ? { ...message, streaming: false } : message));
    }
  }, [conversationId, getContext, kind, loadConversations, mode]);

  const send = useCallback(async (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const base = messages;
    const assistantIndex = base.length + 1;
    setMessages([
      ...base,
      { role: "user", content: prompt },
      { role: "assistant", content: "", streaming: true },
    ]);
    await run(prompt, base, assistantIndex);
  }, [busy, messages, run]);

  const regenerate = useCallback(async () => {
    if (busy) return;
    const lastUserIndex = messages.map((message) => message.role).lastIndexOf("user");
    if (lastUserIndex < 0) return;
    const prompt = messages[lastUserIndex].content;
    const history = messages.slice(0, lastUserIndex);
    const base = [...history, { role: "user" as const, content: prompt }];
    setMessages([...base, { role: "assistant", content: "", streaming: true }]);
    await run(prompt, history, base.length);
  }, [busy, messages, run]);

  return {
    messages,
    conversations,
    conversationId,
    mode,
    setMode,
    busy,
    error,
    provider,
    setError,
    send,
    regenerate,
    stop,
    newChat,
    openConversation,
    deleteConversation,
    loadConversations,
  };
}
