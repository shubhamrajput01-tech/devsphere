"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { ArrowLeft, Github, MapPin, Trophy } from "lucide-react";
import { api } from "@/lib/client-api";
import { Avatar, Badge, ErrorBanner, Spinner } from "@/components/ui";
import { MediaGallery, type MediaAsset } from "@/components/media-uploader";
import { asTextList, relativeTime } from "@/lib/utils";

type PublicProfile = {
  user: { id: string; name: string; avatarUrl: string | null; role: string; createdAt: string; profile: { headline: string | null; about: string | null; location: string | null; github: string | null; skills: string | string[] | null; languages: string | string[] | null } | null };
  achievements: { id: string; label: string; source: string; earnedAt: string }[];
  repositories: { id: string; name: string; description: string | null; _count: { commits: number } }[];
  submissions: { id: string; verdict: string; createdAt: string; problem: { title: string; slug: string; difficulty: string } }[];
  posts: { id: string; body: string; createdAt: string }[];
  media: MediaAsset[];
  counts: { following: number; followers: number };
};

export default function PublicProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <PublicProfile id={id} />;
}

function PublicProfile({ id }: { id: string }) {
  const [data, setData] = useState<PublicProfile | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<PublicProfile>(`/api/profile/${id}`).then(setData).catch((err) => setError(err.message)); }, [id]);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <Spinner />;
  const { user } = data;
  const skills = asTextList(user.profile?.skills);
  return (
    <div className="animate-in space-y-5">
      <Link href="/community" className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-brand-400"><ArrowLeft size={13} />Community</Link>
      <div className="panel p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={user.name} url={user.avatarUrl} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">{user.name}</h1>
            <p className="text-sm text-brand-400">{user.profile?.headline ?? user.role.toLowerCase()}</p>
            <p className="mt-1 text-xs text-fg-subtle">Joined {relativeTime(user.createdAt)} · {data.counts.followers} followers · {data.counts.following} following</p>
            {user.profile?.location && <p className="mt-1 flex items-center gap-1 text-xs text-fg-muted"><MapPin size={12} />{user.profile.location}</p>}
            {user.profile?.github && <a href={user.profile.github} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand-400"><Github size={12} />GitHub</a>}
          </div>
        </div>
        {user.profile?.about && <p className="mt-4 whitespace-pre-wrap text-sm text-fg-muted">{user.profile.about}</p>}
        <div className="mt-4 flex flex-wrap gap-2">{skills.map((skill) => <Badge key={skill} tone="blue">{skill}</Badge>)}</div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="card-title">Recent solves</h2>
          <div className="mt-3 space-y-2">
            {data.submissions.length === 0 && <p className="text-sm text-fg-muted">No public solves yet.</p>}
            {data.submissions.map((submission) => <Link key={submission.id} href={`/practice/${submission.problem.slug}`} className="block rounded-lg border border-surface-line p-2 text-sm hover:border-brand-500/40"><span className="font-medium">{submission.problem.title}</span><span className="ml-2 text-xs text-fg-subtle">{submission.problem.difficulty} · {relativeTime(submission.createdAt)}</span></Link>)}
          </div>
        </section>
        <section className="panel p-5">
          <h2 className="card-title flex items-center gap-2"><Trophy size={15} />Achievements</h2>
          <div className="mt-3 space-y-2">{data.achievements.length === 0 && <p className="text-sm text-fg-muted">No achievements yet.</p>}{data.achievements.map((item) => <p key={item.id} className="text-sm text-fg-muted">{item.label} · <span className="text-xs text-fg-subtle">{item.source}</span></p>)}</div>
        </section>
        <section className="panel p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="card-title">Portfolio</h2>
            <span className="text-xs text-fg-subtle">{(data.media ?? []).filter((asset) => asset.kind !== "AVATAR").length} shared uploads</span>
          </div>
          <p className="mt-1 text-xs text-fg-muted">Browse photos, demo videos and certificates. Use the filters to jump to a category.</p>
          <div className="mt-3"><MediaGallery assets={data.media ?? []} /></div>
        </section>
        <section className="panel p-5">
          <h2 className="card-title">Public repositories</h2>
          <div className="mt-3 space-y-2">{data.repositories.length === 0 && <p className="text-sm text-fg-muted">No public repositories.</p>}{data.repositories.map((repo) => <Link key={repo.id} href={`/repositories/${repo.id}`} className="block rounded-lg border border-surface-line p-2 text-sm hover:border-brand-500/40">{repo.name} <span className="text-xs text-fg-subtle">· {repo._count.commits} commits</span></Link>)}</div>
        </section>
        <section className="panel p-5">
          <h2 className="card-title">Recent posts</h2>
          <div className="mt-3 space-y-2">{data.posts.length === 0 && <p className="text-sm text-fg-muted">No posts yet.</p>}{data.posts.map((post) => <p key={post.id} className="rounded-lg border border-surface-line p-2 text-sm text-fg-muted">{post.body} <span className="text-xs text-fg-subtle">· {relativeTime(post.createdAt)}</span></p>)}</div>
        </section>
      </div>
    </div>
  );
}
