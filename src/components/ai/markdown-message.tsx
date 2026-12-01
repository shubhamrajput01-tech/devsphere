"use client";

import { useState } from "react";
import { Check, Clipboard, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AiSource } from "./use-ai-chat";

const KEYWORDS = new Set([
  "async", "await", "break", "case", "catch", "class", "const", "continue", "def", "default",
  "delete", "do", "elif", "else", "export", "extends", "false", "finally", "for", "from",
  "function", "if", "import", "in", "instanceof", "interface", "lambda", "let", "new", "none",
  "null", "public", "private", "protected", "raise", "return", "static", "super", "switch",
  "this", "throw", "true", "try", "type", "typeof", "undefined", "var", "void", "while",
  "yield", "int", "float", "string", "bool", "char", "long", "double", "select", "insert",
  "update", "delete", "where", "join", "group", "order", "by", "limit", "offset",
]);

function highlight(code: string, language: string) {
  const parts: React.ReactNode[] = [];
  const pattern = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)\b/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(code)) !== null) {
    if (match.index > last) parts.push(code.slice(last, match.index));
    const value = match[0];
    if (match[1]) parts.push(<span key={key++} className="text-emerald-400/80">{value}</span>);
    else if (match[2]) parts.push(<span key={key++} className="text-amber-300/90">{value}</span>);
    else if (match[3]) parts.push(<span key={key++} className="text-violet-300/90">{value}</span>);
    else if (KEYWORDS.has(value.toLowerCase())) parts.push(<span key={key++} className="text-brand-400">{value}</span>);
    else parts.push(value);
    last = match.index + value.length;
  }
  if (last < code.length) parts.push(code.slice(last));
  return parts;
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-2 overflow-hidden rounded-lg border border-surface-line bg-surface-base">
      <div className="flex items-center justify-between border-b border-surface-line px-3 py-1 text-[10px] uppercase tracking-wider text-fg-subtle">
        <span>{language || "code"}</span>
        <button
          className="inline-flex items-center gap-1 hover:text-fg"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1200);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check size={11} /> : <Clipboard size={11} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[11px] leading-relaxed text-fg"><code>{highlight(code, language)}</code></pre>
    </div>
  );
}

function renderInline(text: string) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index} className="rounded bg-surface-raised px-1 py-0.5 text-[0.9em] text-brand-300">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-semibold text-fg">{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export function MarkdownMessage({ content, sources = [], compact = false }: { content: string; sources?: AiSource[]; compact?: boolean }) {
  const blocks = content.split(/```([a-zA-Z0-9+#-]*)\n([\s\S]*?)```/g);
  return (
    <div className={cn("min-w-0 space-y-2", compact ? "text-xs" : "text-sm")}>
      {blocks.map((block, index) => {
        if (index % 3 === 1) return null;
        if (index % 3 === 2) return <CodeBlock key={index} code={block} language={blocks[index - 1] ?? ""} />;
        return (
          <div key={index} className="space-y-1.5 whitespace-pre-wrap leading-relaxed">
            {block.split("\n").map((line, lineIndex) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lineIndex} className="h-1" />;
              if (/^[-*] /.test(trimmed)) {
                return <div key={lineIndex} className="flex gap-2"><span className="text-brand-400">•</span><span>{renderInline(trimmed.slice(2))}</span></div>;
              }
              if (/^\d+\. /.test(trimmed)) {
                const dot = trimmed.indexOf(". ");
                return <div key={lineIndex} className="flex gap-2"><span className="text-brand-400">{trimmed.slice(0, dot + 1)}</span><span>{renderInline(trimmed.slice(dot + 2))}</span></div>;
              }
              return <div key={lineIndex}>{renderInline(line)}</div>;
            })}
          </div>
        );
      })}
      {sources.length > 0 && (
        <div className="mt-3 border-t border-surface-line pt-2">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Sources</p>
          <div className="flex flex-wrap gap-1.5">
            {sources.slice(0, 6).map((source, index) => {
              const href = safeUrl(source.url);
              return href ? (
                <a key={index} href={href} target="_blank" rel="noreferrer noopener" className="inline-flex max-w-full items-center gap-1 rounded-full border border-surface-line bg-surface-raised px-2 py-1 text-[10px] text-fg-muted hover:border-brand-500/40 hover:text-brand-400">
                  <ExternalLink size={10} className="shrink-0" />
                  <span className="truncate">{source.title || href}</span>
                </a>
              ) : (
                <span key={index} className="rounded-full border border-surface-line px-2 py-1 text-[10px] text-fg-subtle">{source.title}</span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
