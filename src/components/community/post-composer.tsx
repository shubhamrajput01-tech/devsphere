"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  CalendarDays, Code2, FileText, FolderGit2, HelpCircle, ImagePlus, Link2,
  LoaderCircle, MessageSquare, Send, Tag, Trophy, Video, X,
} from "lucide-react";
import { post, upload } from "@/lib/client-api";
import { cn } from "@/lib/utils";

export type CommunityPostType = "post" | "question" | "achievement" | "project" | "article";
export type PostMedia = { url: string; type: "image" | "video"; caption: string };
export type PostContent = {
  title?: string; excerpt?: string; link?: string; tags?: string[]; tech?: string[];
  media?: PostMedia[]; language?: string; code?: string; issuer?: string;
  earnedAt?: string; proofUrl?: string; repoUrl?: string; liveUrl?: string; readTime?: string;
};
export type ComposerSeed = { type: CommunityPostType; body: string; token: number };

const TYPES: { id: CommunityPostType; label: string; icon: typeof MessageSquare }[] = [
  { id: "post", label: "Post", icon: MessageSquare },
  { id: "question", label: "Question", icon: HelpCircle },
  { id: "achievement", label: "Achievement", icon: Trophy },
  { id: "project", label: "Project", icon: FolderGit2 },
  { id: "article", label: "Article", icon: FileText },
];

const PLACEHOLDERS: Record<CommunityPostType, string> = {
  post: "What are you building, learning or thinking about?",
  question: "Describe the problem, the error and what you have tried…",
  achievement: "What did you accomplish? Share the story behind it…",
  project: "Give people a quick overview of what the project does and why it matters…",
  article: "Write your article or paste the opening section here…",
};

const EMPTY_FIELDS = {
  title: "", link: "", tags: "", language: "", code: "", excerpt: "",
  issuer: "", earnedAt: "", proofUrl: "", repoUrl: "", liveUrl: "", readTime: "",
};

function listValue(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 8);
}

export function PostComposer({
  seed,
  onPublished,
  onError,
}: {
  seed?: ComposerSeed;
  onPublished: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [type, setType] = useState<CommunityPostType>("post");
  const [body, setBody] = useState("");
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!seed) return;
    setType(seed.type);
    setBody(seed.body);
    window.setTimeout(() => {
      bodyRef.current?.focus();
      bodyRef.current?.setSelectionRange(seed.body.length, seed.body.length);
    }, 80);
  }, [seed]);

  function updateField(key: keyof typeof EMPTY_FIELDS, value: string) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, 4 - media.length);
    event.target.value = "";
    if (!files.length) return;
    setUploading(true);
    const uploaded: PostMedia[] = [];
    try {
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        form.append("title", file.name.replace(/\.[^.]+$/, ""));
        const asset = await upload<{ url: string; type: "image" | "video" }>("/api/post-uploads", form);
        uploaded.push({ url: asset.url, type: asset.type, caption: "" });
      }
      setMedia((current) => [...current, ...uploaded]);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not upload that attachment.");
    } finally {
      setUploading(false);
    }
  }

  function updateCaption(index: number, caption: string) {
    setMedia((current) => current.map((item, position) => position === index ? { ...item, caption } : item));
  }

  async function publish() {
    const text = body.trim();
    if (!text) {
      onError(`Write ${type === "question" ? "your question" : type === "article" ? "your article" : "something"} before publishing.`);
      return;
    }
    if (type !== "post" && !fields.title.trim()) {
      onError(type === "question" ? "Add a short question title." : type === "article" ? "Add an article title." : `Add a ${type} title.`);
      return;
    }
    const content: PostContent = {};
    if (fields.title.trim()) content.title = fields.title.trim();
    const tags = listValue(fields.tags);
    if (tags.length && type !== "project") content.tags = tags;
    if (media.length) content.media = media;
    let resourceUrl = "";
    if (type === "question") {
      if (fields.language.trim()) content.language = fields.language.trim();
      if (fields.code.trim()) content.code = fields.code.trim();
    }
    if (type === "achievement") {
      if (fields.issuer.trim()) content.issuer = fields.issuer.trim();
      if (fields.earnedAt.trim()) content.earnedAt = fields.earnedAt.trim();
      if (fields.proofUrl.trim()) content.proofUrl = fields.proofUrl.trim();
      resourceUrl = fields.proofUrl.trim();
    }
    if (type === "project") {
      const projectTech = listValue(fields.tags);
      if (projectTech.length) content.tech = projectTech;
      if (fields.repoUrl.trim()) content.repoUrl = fields.repoUrl.trim();
      if (fields.liveUrl.trim()) content.liveUrl = fields.liveUrl.trim();
      resourceUrl = fields.liveUrl.trim() || fields.repoUrl.trim();
    }
    if (type === "article") {
      if (fields.excerpt.trim()) content.excerpt = fields.excerpt.trim();
      if (fields.readTime.trim()) content.readTime = fields.readTime.trim();
      if (fields.link.trim()) content.link = fields.link.trim();
      resourceUrl = fields.link.trim();
    }
    if (type === "post" && fields.link.trim()) {
      content.link = fields.link.trim();
      resourceUrl = fields.link.trim();
    }

    setPublishing(true);
    try {
      await post("/api/posts", { body: text, type, resourceUrl, content });
      setBody("");
      setFields(EMPTY_FIELDS);
      setMedia([]);
      await onPublished();
      bodyRef.current?.focus();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not publish post.");
    } finally {
      setPublishing(false);
    }
  }

  const busy = uploading || publishing;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap gap-1.5 border-b border-surface-line p-3">
        {TYPES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setType(id)}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              type === id ? "bg-brand-500/15 text-brand-300" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
            )}
          >
            <Icon size={14} />{label}
          </button>
        ))}
      </div>

      <div className="space-y-3 p-4">
        {type !== "post" && (
          <input
            className="input"
            placeholder={type === "question" ? "Question title" : type === "article" ? "Article title" : type === "project" ? "Project name" : "Achievement title"}
            value={fields.title}
            onChange={(event) => updateField("title", event.target.value)}
            maxLength={160}
          />
        )}

        <textarea
          ref={bodyRef}
          className="input min-h-24 resize-y"
          placeholder={PLACEHOLDERS[type]}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={4000}
        />

        {type === "question" && (
          <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
            <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <Tag size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Tags, e.g. react, sql, debugging" value={fields.tags} onChange={(event) => updateField("tags", event.target.value)} />
            </label>
            <input className="input text-xs" placeholder="Language (optional)" value={fields.language} onChange={(event) => updateField("language", event.target.value)} maxLength={40} />
            <label className="sm:col-span-2">
              <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-fg-muted"><Code2 size={12} />Code or error output (optional)</span>
              <textarea className="input min-h-24 font-mono text-xs" placeholder="Paste the smallest useful code snippet or error…" value={fields.code} onChange={(event) => updateField("code", event.target.value)} maxLength={6000} />
            </label>
          </div>
        )}

        {type === "achievement" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="input text-xs" placeholder="Awarded by / issuer" value={fields.issuer} onChange={(event) => updateField("issuer", event.target.value)} maxLength={160} />
            <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <CalendarDays size={13} className="text-fg-subtle" />
              <input type="date" className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none [color-scheme:dark]" value={fields.earnedAt} onChange={(event) => updateField("earnedAt", event.target.value)} />
            </label>
            <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <Link2 size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Proof / certificate link (optional)" value={fields.proofUrl} onChange={(event) => updateField("proofUrl", event.target.value)} />
            </label>
          </div>
        )}

        {type === "project" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <Tag size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Tech stack, e.g. Next.js, Python" value={fields.tags} onChange={(event) => updateField("tags", event.target.value)} />
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <FolderGit2 size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Repository URL (optional)" value={fields.repoUrl} onChange={(event) => updateField("repoUrl", event.target.value)} />
            </label>
            <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <Link2 size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Live demo URL (optional)" value={fields.liveUrl} onChange={(event) => updateField("liveUrl", event.target.value)} />
            </label>
          </div>
        )}

        {type === "article" && (
          <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
            <input className="input text-xs" placeholder="Short excerpt shown in the feed" value={fields.excerpt} onChange={(event) => updateField("excerpt", event.target.value)} maxLength={600} />
            <input className="input text-xs" placeholder="Read time" value={fields.readTime} onChange={(event) => updateField("readTime", event.target.value)} maxLength={40} />
            <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <Tag size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Tags, e.g. architecture, career" value={fields.tags} onChange={(event) => updateField("tags", event.target.value)} />
            </label>
            <label className="sm:col-span-2 flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
              <Link2 size={13} className="text-fg-subtle" />
              <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Original article link (optional)" value={fields.link} onChange={(event) => updateField("link", event.target.value)} />
            </label>
          </div>
        )}

        {type === "post" && (
          <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3">
            <Link2 size={13} className="text-fg-subtle" />
            <input className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" placeholder="Add a link (optional)" value={fields.link} onChange={(event) => updateField("link", event.target.value)} />
          </label>
        )}

        <div className="rounded-xl border border-surface-line bg-surface-base/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold">Photos &amp; videos</p>
              <p className="mt-0.5 text-[11px] text-fg-subtle">Add up to 4 attachments with a caption for each.</p>
            </div>
            <button type="button" className="btn-outline px-2.5 py-1.5 text-xs" onClick={() => fileRef.current?.click()} disabled={uploading || media.length >= 4}>
              {uploading ? <LoaderCircle size={13} className="animate-spin" /> : <ImagePlus size={13} />}
              {uploading ? "Uploading…" : "Add media"}
            </button>
            <input ref={fileRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(event) => void addFiles(event)} />
          </div>
          {media.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {media.map((item, index) => (
                <div key={`${item.url}-${index}`} className="overflow-hidden rounded-lg border border-surface-line bg-surface-base/60">
                  <div className="relative aspect-video bg-black/30">
                    {item.type === "video" ? (
                      <video className="h-full w-full object-cover" src={item.url} controls preload="metadata" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="h-full w-full object-cover" src={item.url} alt="" />
                    )}
                    <button type="button" onClick={() => setMedia((current) => current.filter((_, position) => position !== index))} className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-rose-500" aria-label="Remove attachment">
                      <X size={12} />
                    </button>
                    <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">{item.type === "video" ? <Video size={10} /> : "IMG"}</span>
                  </div>
                  <input className="w-full bg-transparent px-2.5 py-2 text-[11px] outline-none" placeholder="Write a caption…" value={item.caption} onChange={(event) => updateCaption(index, event.target.value)} maxLength={240} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-fg-subtle">Keep it useful, original and safe for work.</p>
          <button className="btn-primary" onClick={() => void publish()} disabled={busy || !body.trim()}>
            {publishing ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
            {publishing ? "Publishing…" : "Publish"}
          </button>
        </div>
      </div>
    </div>
  );
}
