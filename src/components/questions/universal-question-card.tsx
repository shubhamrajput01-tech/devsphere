"use client";

import Link from "next/link";
import { ArrowUpRight, BookOpen, Building2, CheckCircle2, Clock3, ExternalLink, FileText, Globe2, Layers3 } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";

export type UniversalQuestion = {
  id: string;
  origin: "internal" | "external";
  label: string;
  title: string;
  excerpt: string;
  description: string;
  url: string;
  href: string;
  source: string;
  sourceKey: string;
  difficulty: string;
  subject: string;
  language: string;
  questionType: string;
  university: string;
  tags: string[];
  examples: string;
  constraints: string;
  createdAt: string;
  fullAvailable: boolean;
  attribution: string;
  score: number;
};

const tone = (level: string) => (level === "EASY" ? "green" : level === "MEDIUM" ? "yellow" : level === "HARD" ? "red" : "neutral") as "green" | "yellow" | "red" | "neutral";

function Shell({ result, children }: { result: UniversalQuestion; children: React.ReactNode }) {
  const className = cn(
    "group flex h-full flex-col rounded-2xl border p-4 transition",
    result.origin === "internal"
      ? "border-brand-500/20 bg-brand-500/[0.04] hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-glow"
      : "border-surface-line bg-surface-panel/70 hover:-translate-y-0.5 hover:border-accent-500/40 hover:shadow-glow",
  );
  if (result.origin === "internal") {
    return <Link href={result.href} className={className}>{children}</Link>;
  }
  return <article className={className}>{children}</article>;
}

export function UniversalQuestionCard({ result }: { result: UniversalQuestion }) {
  return (
    <Shell result={result}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={result.origin === "internal" ? "violet" : "blue"}>
          {result.origin === "internal" ? <BookOpen size={10} /> : <Globe2 size={10} />}
          {result.label}
        </Badge>
        {result.difficulty && <Badge tone={tone(result.difficulty)}>{result.difficulty.toLowerCase()}</Badge>}
        {result.fullAvailable && <Badge tone="green"><CheckCircle2 size={10} />full text</Badge>}
      </div>

      <h3 className="mt-3 flex items-start justify-between gap-2 text-sm font-semibold leading-snug text-fg">
        <span className="line-clamp-2">{result.title}</span>
        <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-fg-subtle transition group-hover:text-brand-400" />
      </h3>

      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-fg-muted">{result.excerpt || "No preview was provided by the source."}</p>

      {(result.constraints || result.examples) && (
        <div className="mt-2 space-y-1 rounded-lg border border-surface-line bg-surface-base/50 p-2 text-[10px] text-fg-subtle">
          {result.constraints && <p className="line-clamp-2"><span className="font-semibold text-fg-muted">Constraints:</span> {result.constraints}</p>}
          {result.examples && <p className="line-clamp-2"><span className="font-semibold text-fg-muted">Example:</span> {result.examples}</p>}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {result.subject && <Badge><Layers3 size={10} />{result.subject}</Badge>}
        {result.language && <Badge tone="blue">{result.language}</Badge>}
        {result.tags.slice(0, 3).map((tag) => <Badge key={tag}>{tag}</Badge>)}
      </div>

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-surface-line pt-2.5 text-[10px] text-fg-subtle">
          <span className="flex items-center gap-1"><Globe2 size={10} />{result.source}</span>
          {result.questionType && <span className="flex items-center gap-1"><FileText size={10} />{result.questionType}</span>}
          {result.university && <span className="flex items-center gap-1"><Building2 size={10} />{result.university}</span>}
          {result.createdAt && <span className="flex items-center gap-1"><Clock3 size={10} />{relativeTime(result.createdAt)}</span>}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate text-[10px] text-fg-subtle">via {result.attribution || result.source}</span>
          {result.origin === "external" && (
            <a
              href={result.url}
              target="_blank"
              rel="noreferrer noopener"
              onClick={(event) => event.stopPropagation()}
              className="btn-outline shrink-0 px-2 py-1 text-[10px]"
            >
              Open original <ExternalLink size={10} />
            </a>
          )}
        </div>
      </div>
    </Shell>
  );
}
