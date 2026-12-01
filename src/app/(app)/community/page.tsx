"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BadgeCheck, Bookmark, CalendarDays, ExternalLink, FileText, FolderGit2,
  Github, Globe, Heart, HelpCircle, MessageCircle, MessageSquare, Tag, Trophy, UserPlus,
} from "lucide-react";
import { api, post } from "@/lib/client-api";
import { PostComposer, type ComposerSeed, type CommunityPostType, type PostContent } from "@/components/community/post-composer";
import { Avatar, Badge, EmptyState, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { asTextList, cn, relativeTime, safeHttpUrl } from "@/lib/utils";

type Post = {
  id: string; body: string; type: string; resourceUrl: string | null; content: PostContent | null; createdAt: string;
  author: { id: string; name: string; avatarUrl: string | null; role: string };
  problem: { title: true; slug: string; difficulty: string } | { id: string; title: string; slug: string; difficulty: string } | null;
  comments: { id: string; body: string; createdAt: string; author: { name: string; avatarUrl: string | null } }[];
  _count: { comments: number; likes: number; saves: number };
  liked: boolean; saved: boolean;
};
type Person = {
  id: string; name: string; role: string; avatarUrl: string | null; followed: boolean;
  connectionStatus: string | null;
  profile: { headline: string | null; skills: string | string[] | null; github: string | null } | null;
  _count: { followers: number; submissions: number };
};

function PostPresentation({ item }: { item: Post }) {
  const content = item.content;
  const media = (content?.media ?? []).flatMap((entry) => {
    const url = safeHttpUrl(entry.url);
    return url ? [{ ...entry, url }] : [];
  });
  const repoUrl = safeHttpUrl(content?.repoUrl);
  const liveUrl = safeHttpUrl(content?.liveUrl);
  const proofUrl = safeHttpUrl(content?.proofUrl);
  const articleLink = safeHttpUrl(content?.link);
  const resourceUrl = safeHttpUrl(item.resourceUrl);
  const TypeIcon = item.type === "achievement" ? Trophy : item.type === "project" ? FolderGit2 : item.type === "article" ? FileText : item.type === "question" ? HelpCircle : MessageSquare;
  const showResource = resourceUrl && ![repoUrl, liveUrl, proofUrl, articleLink].includes(resourceUrl);

  return (
    <div className="mt-3 space-y-3">
      {content?.title && (
        <h3 className="flex items-start gap-2 text-base font-semibold leading-snug">
          <TypeIcon size={17} className="mt-0.5 shrink-0 text-brand-400" />
          <span>{content.title}</span>
        </h3>
      )}
      {content?.excerpt && <p className="text-sm leading-relaxed text-fg-muted">{content.excerpt}</p>}
      {item.type === "article" && content?.excerpt ? (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-brand-400">Read full article</summary>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p>
        </details>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p>
      )}
      {(content?.issuer || content?.earnedAt) && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-fg-subtle">
          {content.issuer && <span className="flex items-center gap-1"><Trophy size={12} />{content.issuer}</span>}
          {content.earnedAt && <span className="flex items-center gap-1"><CalendarDays size={12} />{content.earnedAt}</span>}
        </div>
      )}
      {(content?.tech?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">{content?.tech?.map((entry) => <Badge key={entry} tone="violet">{entry}</Badge>)}</div>
      )}
      {(content?.tags?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">{content?.tags?.map((entry) => <Badge key={entry} tone="blue"><Tag size={10} className="mr-1" />{entry}</Badge>)}</div>
      )}
      {content?.code && <pre className="overflow-x-auto rounded-lg border border-surface-line bg-surface-base/70 p-3 text-xs text-fg-muted"><code>{content.code}</code></pre>}
      {media.length > 0 && (
        <div className={cn("grid gap-2", media.length > 1 && "sm:grid-cols-2")}>
          {media.map((entry, index) => (
            <figure key={`${entry.url}-${index}`} className="overflow-hidden rounded-xl border border-surface-line bg-surface-base/40">
              {entry.type === "video" ? (
                <video className="aspect-video w-full bg-black/30" src={entry.url} controls preload="metadata" />
              ) : (
                <a href={entry.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="aspect-video w-full object-cover" src={entry.url} alt={entry.caption || `Attachment ${index + 1}`} />
                </a>
              )}
              {entry.caption && <figcaption className="px-3 py-2 text-xs text-fg-muted">{entry.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
      {(repoUrl || liveUrl || proofUrl || articleLink || showResource) && (
        <div className="flex flex-wrap gap-2">
          {repoUrl && <a className="btn-outline px-2.5 py-1.5 text-xs" href={repoUrl} target="_blank" rel="noreferrer"><Github size={13} />Repository</a>}
          {liveUrl && <a className="btn-outline px-2.5 py-1.5 text-xs" href={liveUrl} target="_blank" rel="noreferrer"><Globe size={13} />Live demo</a>}
          {proofUrl && <a className="btn-outline px-2.5 py-1.5 text-xs" href={proofUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} />View proof</a>}
          {articleLink && <a className="btn-outline px-2.5 py-1.5 text-xs" href={articleLink} target="_blank" rel="noreferrer"><ExternalLink size={13} />Original article</a>}
          {showResource && <a className="btn-outline px-2.5 py-1.5 text-xs" href={resourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} />Open link</a>}
        </div>
      )}
      {item.type === "article" && content?.readTime && <p className="text-[11px] text-fg-subtle">{content.readTime} read</p>}
      {item.type === "question" && content?.language && <p className="text-[11px] text-fg-subtle">Language: {content.language}</p>}
    </div>
  );
}

export default function CommunityPage() {
  const [tab, setTab] = useState<"feed" | "people">("feed");
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [query, setQuery] = useState("");
  const [seed, setSeed] = useState<ComposerSeed>();
  const [error, setError] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  async function loadFeed() {
    try {
      setPosts(await api<Post[]>("/api/posts"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the community feed.");
    }
  }
  async function loadPeople(q = ""): Promise<Person[]> {
    try {
      const result = await api<Person[]>(`/api/people${q ? `?q=${encodeURIComponent(q)}` : ""}`);
      setPeople(result);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load developers.");
      return [];
    }
  }
  useEffect(() => {
    void loadFeed();
    const params = new URLSearchParams(window.location.search);
    const messageId = params.get("message");
    void loadPeople().then((loaded) => {
      if (!messageId) return;
      const name = params.get("name") || loaded.find((person) => person.id === messageId)?.name || messageId;
      const draft = `@${name} `;
      setTab("feed");
      setSeed({ type: "question" as CommunityPostType, body: draft, token: Date.now() });
    });
    if (params.get("new") === "1") {
      setTab("feed");
      setSeed({ type: "post" as CommunityPostType, body: "", token: Date.now() });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  async function interact(postId: string, action: string, extra: Record<string, string> = {}) {
    try {
      await post(`/api/posts/${postId}/interactions`, { action, ...extra });
      await loadFeed();
    } catch (err) { setError(err instanceof Error ? err.message : "Action failed."); }
  }

  async function sendComment(postId: string) {
    try {
      await post(`/api/posts/${postId}/interactions`, { action: "COMMENT", body: commentDrafts[postId] ?? "" });
      setCommentDrafts({ ...commentDrafts, [postId]: "" });
      await loadFeed();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not post comment."); }
  }

  async function personAction(id: string, action: string) {
    try {
      await post(`/api/people/${id}`, { action });
      await loadPeople(query);
    } catch (err) { setError(err instanceof Error ? err.message : "Action failed."); }
  }

  return (
    <div className="animate-in space-y-5">
      <PageHeader title="Developer Community" subtitle="Share wins, ask questions and build your network." />
      {error && <ErrorBanner message={error} onRetry={() => { setError(""); void loadFeed(); void loadPeople(query); }} />}
      <div className="flex gap-1 border-b border-surface-line">
        {(["feed", "people"] as const).map((item) => (
          <button key={item} onClick={() => setTab(item)} className={cn("border-b-2 px-4 py-2 text-sm capitalize", tab === item ? "border-brand-500 text-brand-400" : "border-transparent text-fg-muted hover:text-fg")}>{item}</button>
        ))}
      </div>

      {tab === "feed" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <div className="space-y-4">
            <PostComposer seed={seed} onPublished={loadFeed} onError={setError} />
            {!posts ? <Spinner /> : posts.length === 0 ? (
              <div className="panel p-8"><EmptyState title="The feed is quiet" description="Be the first to share a win or ask a question." /></div>
            ) : posts.map((item) => (
              <article key={item.id} className="panel p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={item.author.name} url={item.author.avatarUrl} />
                  <div>
                    <p className="flex items-center gap-1 text-sm font-medium">{item.author.name}{item.author.role === "RECRUITER" && <BadgeCheck size={14} className="text-brand-400" />}</p>
                    <p className="text-xs text-fg-subtle">{relativeTime(item.createdAt)} · {item.type}</p>
                  </div>
                </div>
                <PostPresentation item={item} />
                {item.problem && <Link href={`/practice/${item.problem.slug}`} className="mt-2 inline-block rounded-lg bg-brand-500/10 px-2 py-1 text-xs text-brand-400">Problem: {item.problem.title}</Link>}
                <div className="mt-4 flex flex-wrap gap-4 border-t border-surface-line pt-3 text-xs text-fg-muted">
                  <button className={cn("flex items-center gap-1", item.liked && "text-rose-400")} onClick={() => interact(item.id, item.liked ? "UNLIKE" : "LIKE")}><Heart size={14} fill={item.liked ? "currentColor" : "none"} />{item._count.likes}</button>
                  <span className="flex items-center gap-1"><MessageCircle size={14} />{item._count.comments}</span>
                  <button className={cn("flex items-center gap-1", item.saved && "text-brand-400")} onClick={() => interact(item.id, item.saved ? "UNSAVE" : "SAVE")}><Bookmark size={14} fill={item.saved ? "currentColor" : "none"} />{item._count.saves}</button>
                </div>
                <div className="mt-3 space-y-2">
                  {item.comments.map((comment) => (
                    <div key={comment.id} className="flex gap-2 text-sm"><Avatar name={comment.author.name} url={comment.author.avatarUrl} size={24} /><p><span className="font-medium">{comment.author.name}</span> <span className="text-fg-muted">{comment.body}</span></p></div>
                  ))}
                  <div className="flex gap-2">
                    <input className="input" placeholder="Write a comment…" value={commentDrafts[item.id] ?? ""} onChange={(event) => setCommentDrafts({ ...commentDrafts, [item.id]: event.target.value })} />
                    <button className="btn-outline" onClick={() => void sendComment(item.id)}>Send</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <aside className="space-y-4">
            <div className="panel p-4">
              <h2 className="card-title">Find developers</h2>
              <input className="input mt-3" placeholder="Search name, skill…" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void loadPeople(query); }} />
              <button className="btn-outline mt-2 w-full" onClick={() => void loadPeople(query)}>Search</button>
            </div>
            <div className="panel p-4">
              <details>
                <summary className="cursor-pointer card-title">Guidelines</summary>
                <ul className="mt-3 space-y-2 text-xs text-fg-muted">
                  <li>Share original work and credit sources.</li>
                  <li>Be constructive when reviewing code or answers.</li>
                  <li>Never post secrets, tokens or private data.</li>
                </ul>
              </details>
            </div>
          </aside>
        </div>
      )}

      {tab === "people" && (
        <div>
          <div className="mb-4 flex gap-2"><input className="input" placeholder="Search developers by name or skill…" value={query} onChange={(event) => setQuery(event.target.value)} /><button className="btn-outline" onClick={() => void loadPeople(query)}>Search</button></div>
          {!people ? <Spinner /> : people.length === 0 ? <div className="panel p-8"><EmptyState title="No developers found" description="Try a different search." /></div> : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {people.map((person) => {
                const [status, direction] = (person.connectionStatus ?? "").split(":");
                return (
                  <div key={person.id} className="panel p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={person.name} url={person.avatarUrl} />
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{person.name}</p><p className="truncate text-xs text-fg-subtle">{person.profile?.headline ?? person.role.toLowerCase()}</p></div>
                    </div>
                    <p className="mt-3 line-clamp-2 min-h-9 text-xs text-fg-muted">{asTextList(person.profile?.skills).join(", ") || "Skills not added yet."}</p>
                    <p className="mt-2 text-[11px] text-fg-subtle">{person._count.followers} followers · {person._count.submissions} solved</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn-outline" onClick={() => personAction(person.id, person.followed ? "UNFOLLOW" : "FOLLOW")}>{person.followed ? "Following" : "Follow"}</button>
                      {!person.connectionStatus && <button className="btn-primary" onClick={() => personAction(person.id, "CONNECT")}><UserPlus size={14} />Connect</button>}
                      {status === "PENDING" && <Badge tone="orange">{direction === "sent" ? "Request sent" : "Wants to connect"}</Badge>}
                      {status === "PENDING" && direction === "received" && <button className="btn-primary" onClick={() => personAction(person.id, "ACCEPT")}>Accept</button>}
                      {status === "ACCEPTED" && <Badge tone="green">Connected</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
