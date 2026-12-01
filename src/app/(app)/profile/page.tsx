"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Award, BookOpen, Briefcase, Check, Github, Globe,
  Heart, Image as ImageIcon, Linkedin, MapPin, MessageCircle, Pencil, Send, Sparkles, Target,
  ThumbsUp, Trophy, UserPlus, Users, X, type LucideIcon,
} from "lucide-react";
import { api, patch, post } from "@/lib/client-api";
import { Avatar, Badge, Card, EmptyState, ErrorBanner, ProgressBar, Spinner, StatCard } from "@/components/ui";
import { AvatarUploader, MediaManager, type MediaAsset, type MediaKind } from "@/components/media-uploader";
import { asTextList, cn, relativeTime } from "@/lib/utils";

type ProfileData = {
  user: { id: string; name: string; email: string; role: string; avatarUrl: string | null; skillLevel: string | null; interests: string | string[] | null; goals: string | null; preferredLanguage: string | null; careerGoal: string | null; emailVerified: boolean };
  profile: { headline: string | null; about: string | null; location: string | null; website: string | null; github: string | null; linkedin: string | null; skills: string | string[] | null; languages: string | string[] | null; education: string | string[] | null; experience: string | null; certificates: string | string[] | null; showcase: string | string[] | null; isPublic: boolean; resumeUrl: string | null };
  goals: { id: string; text: string; completed: boolean; targetDate: string | null }[];
  achievements: { id: string; label: string; source: string; earnedAt: string }[];
  media: MediaAsset[];
  counts: { submissions: number; projects: number; repositories: number; posts: number; following: number; followers: number };
};

type Person = {
  id: string; name: string; role: string; avatarUrl: string | null; headline: string | null;
  skills: string | null; languages?: string | null; mutual: number; posts?: number;
  followed?: boolean; connectionStatus?: string | null; shared?: string[]; createdAt?: string;
};
type Activity = {
  id: string; body: string; type: string; createdAt: string;
  author: { id: string; name: string; avatarUrl: string | null; role: string; profile?: { headline: string | null } };
  comments: { id: string; body: string; author: { name: string } }[];
  _count: { likes: number; comments: number }; liked: boolean; saved: boolean;
  problem?: { title: string; slug: string; difficulty: string } | null;
};
type Opportunity = {
  id: string; title: string; description: string; skills: string | null; location: string | null;
  type: string; salary: string | null; companyName: string | null; companyVerified: boolean;
  matches: string[]; applied: boolean; createdAt: string;
};
type Offer = {
  id: string; status: string; createdAt: string; jobId: string; title: string; type: string;
  location: string | null; salary: string | null; company: { name: string; verified: boolean } | null;
};
type Event = { id: string; title: string; description: string | null; startsAt: string; location: string | null };
type NetworkData = {
  friends: Person[]; invitations: Person[]; suggestions: Person[]; activity: Activity[];
  opportunities: Opportunity[]; offers: Offer[]; events: Event[];
};

type Tab = "feed" | "network" | "suggestions" | "portfolio" | "opportunities" | "about";
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "feed", label: "Feed", icon: BookOpen },
  { id: "network", label: "My network", icon: Users },
  { id: "suggestions", label: "People you may know", icon: UserPlus },
  { id: "portfolio", label: "Portfolio", icon: ImageIcon },
  { id: "opportunities", label: "Opportunities", icon: Briefcase },
  { id: "about", label: "About", icon: Sparkles },
];
const tone = (level: string) => (level === "EASY" ? "green" : level === "MEDIUM" ? "yellow" : level === "HARD" ? "red" : "blue") as "green" | "yellow" | "red" | "blue";

export default function ProfilePage() {
  const [data, setData] = useState<ProfileData | null>(null);
  const [network, setNetwork] = useState<NetworkData | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("feed");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [postText, setPostText] = useState("");

  const loadProfile = useCallback(() => {
    return api<ProfileData>("/api/profile").then((result) => {
      setData(result);
      setMedia(result.media ?? []);
      setForm({
        name: result.user.name, avatarUrl: result.user.avatarUrl ?? "", headline: result.profile.headline ?? "",
        about: result.profile.about ?? "", location: result.profile.location ?? "", website: result.profile.website ?? "",
        github: result.profile.github ?? "", linkedin: result.profile.linkedin ?? "", skills: asTextList(result.profile.skills).join(", "),
        languages: asTextList(result.profile.languages).join(", "), education: asTextList(result.profile.education).join(", "), experience: result.profile.experience ?? "",
        certificates: asTextList(result.profile.certificates).join(", "), showcase: asTextList(result.profile.showcase).join(", "), isPublic: result.profile.isPublic,
        skillLevel: result.user.skillLevel ?? "", interests: asTextList(result.user.interests).join(", "), goals: result.user.goals ?? "",
        preferredLanguage: result.user.preferredLanguage ?? "", careerGoal: result.user.careerGoal ?? "",
      });
    });
  }, []);

  const loadNetwork = useCallback(() => {
    return api<NetworkData>("/api/network").then(setNetwork);
  }, []);

  const retry = useCallback(async () => {
    setError("");
    try {
      await Promise.all([loadProfile(), loadNetwork()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your profile.");
    }
  }, [loadProfile, loadNetwork]);

  useEffect(() => { void retry(); }, [retry]);

  async function save() {
    try {
      const payload: Record<string, unknown> = { ...form };
      for (const key of ["avatarUrl", "website", "github", "linkedin", "skillLevel", "careerGoal", "preferredLanguage", "interests"]) {
        if (!String(payload[key] ?? "").trim()) delete payload[key];
      }
      for (const key of ["skills", "languages", "education", "certificates", "showcase"]) {
        payload[key] = asTextList(String(payload[key] ?? ""));
      }
      await patch("/api/profile", payload);
      setEditing(false);
      await loadProfile();
      await loadNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save profile."); }
  }

  function updateMedia(kinds: MediaKind[], next: MediaAsset[]) {
    setMedia([...next, ...media.filter((item) => !kinds.includes(item.kind))]);
  }

  function handleAvatarUploaded(url: string) {
    setData((current) => current ? { ...current, user: { ...current.user, avatarUrl: url } } : current);
    setForm((current) => ({ ...current, avatarUrl: url }));
  }

  async function handleAvatarRemoved() {
    try {
      await patch("/api/profile", { avatarUrl: "" });
      setData((current) => current ? { ...current, user: { ...current.user, avatarUrl: null } } : current);
      setForm((current) => ({ ...current, avatarUrl: "" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove profile picture.");
    }
  }

  async function personAction(id: string, action: string) {
    try {
      await post(`/api/people/${id}`, { action });
      await loadNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update connection."); }
  }

  async function publish() {
    if (!postText.trim()) return;
    try {
      await post("/api/posts", { body: postText.trim(), type: "post" });
      setPostText("");
      await Promise.all([loadProfile(), loadNetwork()]);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not publish post."); }
  }

  async function toggleLike(item: Activity) {
    try {
      await post(`/api/posts/${item.id}/interactions`, { action: item.liked ? "UNLIKE" : "LIKE" });
      setNetwork((current) => current && ({
        ...current,
        activity: current.activity.map((entry) => entry.id === item.id ? { ...entry, liked: !item.liked, _count: { ...entry._count, likes: entry._count.likes + (item.liked ? -1 : 1) } } : entry),
      }));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update post."); }
  }

  if (error && !data && !network) return <ErrorBanner message={error} onRetry={() => void retry()} />;
  if (!data || !network) return <Spinner />;

  const { user, profile, counts, goals, achievements } = data;
  const skillList = asTextList(profile.skills);
  const languageList = asTextList(profile.languages);
  const educationText = asTextList(profile.education).join(", ");
  const certificateText = asTextList(profile.certificates).join(", ");
  const showcaseText = asTextList(profile.showcase).join(", ");
  const stats = [
    { label: "Connections", value: network.friends.length, icon: Users },
    { label: "Followers", value: counts.followers, icon: Trophy },
    { label: "Following", value: counts.following, icon: Award },
    { label: "Posts", value: counts.posts, icon: BookOpen },
    { label: "Solved", value: counts.submissions, icon: Target },
    { label: "Repositories", value: counts.repositories, icon: Github },
  ];
  const checklist = [
    { label: "Write your headline", done: Boolean(profile.headline), action: () => setEditing(true) },
    { label: "List your skills", done: skillList.length > 0, action: () => setEditing(true) },
    { label: "Upload portfolio work", done: media.some((item) => item.kind === "PHOTO" || item.kind === "VIDEO" || item.kind === "CERTIFICATE"), action: () => { setEditing(false); setTab("portfolio"); } },
  ];
  const completedSteps = checklist.filter((step) => step.done).length;

  const personCard = (item: Person, variant: "friend" | "suggestion" | "invitation") => (
    <div key={item.id} className="rounded-xl border border-surface-line bg-surface-base/40 p-4 transition hover:border-brand-500/30">
      <div className="flex items-start gap-3">
        <Link href={`/profile/${item.id}`}><Avatar name={item.name} url={item.avatarUrl} size={44} /></Link>
        <div className="min-w-0 flex-1">
          <Link href={`/profile/${item.id}`} className="text-sm font-semibold hover:text-brand-400">{item.name}</Link>
          <p className="line-clamp-1 text-xs text-fg-muted">{item.headline ?? `${item.role.toLowerCase()} developer`}</p>
          <p className="mt-1 text-[10px] text-fg-subtle">
            {item.mutual > 0 ? `${item.mutual} mutual connection${item.mutual === 1 ? "" : "s"}` : `${item.role.toLowerCase()} · DevSphere`}
            {item.posts !== undefined && ` · ${item.posts} posts`}
          </p>
          {item.shared && item.shared.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">{item.shared.map((shared) => <Badge key={shared} tone="blue">{shared}</Badge>)}</div>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {variant === "invitation" ? (
          <>
            <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => personAction(item.id, "ACCEPT")}><Check size={13} />Accept</button>
            <button className="btn-outline px-3 py-1.5 text-xs" onClick={() => personAction(item.id, "REJECT")}><X size={13} />Ignore</button>
          </>
        ) : variant === "suggestion" ? (
          <>
            <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => personAction(item.id, "CONNECT")}><UserPlus size={13} />Connect</button>
            <button className="btn-outline px-3 py-1.5 text-xs" onClick={() => personAction(item.id, item.followed ? "UNFOLLOW" : "FOLLOW")}>{item.followed ? "Following" : "Follow"}</button>
            <Link className="btn-ghost px-3 py-1.5 text-xs" href={`/community?message=${encodeURIComponent(item.id)}&name=${encodeURIComponent(item.name)}`}><MessageCircle size={13} />Message</Link>
          </>
        ) : (
          <>
            <button className="btn-outline px-3 py-1.5 text-xs" onClick={() => personAction(item.id, item.followed ? "UNFOLLOW" : "FOLLOW")}>{item.followed ? "Following" : "Follow"}</button>
            <Link className="btn-ghost px-3 py-1.5 text-xs" href={`/community?message=${encodeURIComponent(item.id)}&name=${encodeURIComponent(item.name)}`}><MessageCircle size={13} />Message</Link>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="animate-in space-y-5">
      {error && <ErrorBanner message={error} onRetry={() => void retry()} />}

      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={user.name} url={user.avatarUrl} size={56} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="text-xl font-semibold">{user.name}</h1>
              <Badge tone={user.role === "RECRUITER" ? "violet" : "blue"}>{user.role.toLowerCase()}</Badge>
              {profile.isPublic ? <Badge tone="green">public profile</Badge> : <Badge>private</Badge>}
              {user.emailVerified ? <Badge tone="green">verified email</Badge> : <Link href="/verify-email" className="btn-outline">Verify email</Link>}
            </div>
            <p className="mt-0.5 text-sm text-brand-400">{profile.headline ?? "Developer"}</p>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
              {profile.location && <span className="flex items-center gap-1"><MapPin size={13} />{profile.location}</span>}
              <span className="flex items-center gap-1"><Users size={13} />{network.friends.length} connections</span>
              {profile.website && <a href={profile.website} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-brand-400"><Globe size={13} />Website</a>}
              {profile.github && <a href={profile.github} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-brand-400"><Github size={13} />GitHub</a>}
              {profile.linkedin && <a href={profile.linkedin} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-brand-400"><Linkedin size={13} />LinkedIn</a>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline" onClick={() => { setEditing(false); setTab("portfolio"); }}><ImageIcon size={14} />Portfolio</button>
            <button className="btn-outline" onClick={() => setEditing(!editing)}><Pencil size={14} />{editing ? "Cancel" : "Edit profile"}</button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(({ label, value, icon: Icon }) => (
          <StatCard key={label} label={label} value={value} icon={<Icon size={14} />} />
        ))}
      </div>

      {!editing && completedSteps < checklist.length && (
        <details className="panel p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-brand-400">Quick setup — {completedSteps}/{checklist.length} steps done</summary>
          <div className="mt-3">
            <ProgressBar value={completedSteps} max={checklist.length} />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {checklist.map((step) => (
              <button key={step.label} type="button" onClick={step.action} className="flex items-center gap-2 rounded-lg border border-surface-line px-3 py-2 text-left text-xs transition hover:border-brand-500/40 hover:bg-surface-hover">
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full", step.done ? "bg-emerald-500/15 text-emerald-400" : "bg-surface-hover text-fg-subtle")}>
                  {step.done ? <Check size={12} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                </span>
                <span className={cn("flex-1", step.done && "text-fg-subtle line-through")}>{step.label}</span>
                {!step.done && <span className="text-brand-400">Do it</span>}
              </button>
            ))}
          </div>
        </details>
      )}

      {editing ? (
        <div className="panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="card-title">Edit profile</h2><p className="mt-1 text-xs text-fg-muted">Update the details recruiters and collaborators see.</p></div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-outline" onClick={() => setEditing(false)}>Cancel</button>
              <button className="btn-outline" onClick={() => { setEditing(false); setTab("portfolio"); }}><ImageIcon size={14} />Manage portfolio</button>
              <button className="btn-primary" onClick={save}>Save profile</button>
            </div>
          </div>
          <AvatarUploader url={user.avatarUrl} name={user.name} onUploaded={handleAvatarUploaded} onRemoved={() => void handleAvatarRemoved()} />
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ["name", "Name"], ["headline", "Headline"], ["location", "Location"],
              ["website", "Website"], ["github", "GitHub"], ["linkedin", "LinkedIn"], ["preferredLanguage", "Preferred language"],
              ["careerGoal", "Career goal"],
            ].map(([key, label]) => (
              <div key={key}><label className="label">{label}</label><input className="input" value={String(form[key] ?? "")} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></div>
            ))}
            <div>
              <label className="label">Skill level</label>
              <select className="input" value={String(form.skillLevel ?? "")} onChange={(event) => setForm({ ...form, skillLevel: event.target.value })}>
                <option value="">Not set</option>
                <option value="BEGINNER">Beginner</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </div>
          </div>
          {[
            ["about", "About"], ["skills", "Skills (comma separated)"], ["languages", "Languages (comma separated)"],
            ["experience", "Experience"], ["education", "Education"], ["certificates", "Certificates"], ["showcase", "Showcase links"],
            ["interests", "Interests"], ["goals", "Goals"],
          ].map(([key, label]) => (
            <div key={key}><label className="label">{label}</label><textarea className="input min-h-16" value={String(form[key] ?? "")} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></div>
          ))}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.isPublic)} onChange={(event) => setForm({ ...form, isPublic: event.target.checked })} />Public profile</label>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={save}>Save profile</button>
            <button className="btn-outline" onClick={() => { setEditing(false); setTab("portfolio"); }}><ImageIcon size={14} />Manage portfolio</button>
          </div>
        </div>
      ) : (
        <>
          <div className="panel flex gap-1 overflow-x-auto p-1.5">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setTab(id)} className={cn(
                "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition",
                tab === id ? "bg-brand-500/15 text-brand-400" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
              )}>
                <Icon size={14} />{label}
                {id === "network" && network.invitations.length > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{network.invitations.length}</span>}
              </button>
            ))}
          </div>

          {tab === "feed" && (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                <Card title="Share an update">
                  <textarea className="input min-h-20" placeholder="What are you working on, Naveen?" value={postText} onChange={(event) => setPostText(event.target.value)} />
                  <div className="mt-3 flex justify-end"><button className="btn-primary" onClick={publish} disabled={!postText.trim()}><Send size={14} />Post</button></div>
                </Card>

                {network.activity.length === 0 ? (
                  <EmptyState icon={<BookOpen size={26} />} title="Your network is quiet" description="Publish a post or connect with developers to fill this feed." />
                ) : network.activity.map((item) => (
                  <article key={item.id} className="panel p-4">
                    <div className="flex items-start gap-3">
                      <Link href={`/profile/${item.author.id}`}><Avatar name={item.author.name} url={item.author.avatarUrl} size={40} /></Link>
                      <div className="min-w-0 flex-1">
                        <Link href={`/profile/${item.author.id}`} className="text-sm font-semibold hover:text-brand-400">{item.author.name}</Link>
                        <p className="text-[11px] text-fg-subtle">{item.author.profile?.headline ?? `${item.author.role.toLowerCase()} developer`} · {relativeTime(item.createdAt)}</p>
                        <div className="mt-1 flex items-center gap-2"><Badge tone="blue">{item.type}</Badge>{item.problem && <Badge tone={tone(item.problem.difficulty)}>{item.problem.title}</Badge>}</div>
                      </div>
                    </div>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-fg">{item.body}</p>
                    {item.comments.length > 0 && (
                      <div className="mt-3 space-y-2 border-l-2 border-brand-500/30 pl-3">
                        {item.comments.map((comment) => <p key={comment.id} className="text-xs text-fg-muted"><span className="font-semibold text-fg">{comment.author.name}</span> {comment.body}</p>)}
                      </div>
                    )}
                    <div className="mt-4 flex items-center gap-3 border-t border-surface-line pt-3">
                      <button onClick={() => toggleLike(item)} className={cn("flex items-center gap-1.5 text-xs", item.liked ? "text-brand-400" : "text-fg-muted hover:text-brand-400")}>
                        <ThumbsUp size={14} />{item._count.likes} likes
                      </button>
                      <span className="flex items-center gap-1.5 text-xs text-fg-muted"><MessageCircle size={14} />{item._count.comments} comments</span>
                      <Link href="/community" className="ml-auto flex items-center gap-1.5 text-xs text-fg-muted hover:text-brand-400"><Heart size={14} />Community</Link>
                    </div>
                  </article>
                ))}
              </div>

              <aside className="space-y-4">
                <Card title="People you may know">
                  <div className="space-y-3">
                    {network.suggestions.slice(0, 3).map((item) => (
                      <div key={item.id} className="flex items-center gap-2">
                        <Link href={`/profile/${item.id}`}><Avatar name={item.name} url={item.avatarUrl} size={34} /></Link>
                        <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{item.name}</p><p className="truncate text-[10px] text-fg-subtle">{item.headline ?? item.role.toLowerCase()}</p></div>
                        <button className="btn-outline px-2 py-1 text-[10px]" onClick={() => personAction(item.id, "CONNECT")}>Connect</button>
                      </div>
                    ))}
                  </div>
                  <button className="btn-ghost mt-3 w-full justify-center text-xs" onClick={() => setTab("suggestions")}>Show all suggestions</button>
                </Card>

                <Card title="Offers & updates">
                  {network.offers.length === 0 && <p className="text-xs text-fg-muted">No offers yet. Shortlisted applications appear here.</p>}
                  {network.offers.map((item) => (
                    <Link key={item.id} href={`/jobs/${item.jobId}`} className="mt-2 block rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] p-2.5 hover:bg-emerald-500/10">
                      <Badge tone="green">{item.status.toLowerCase()}</Badge>
                      <p className="mt-1 text-xs font-semibold">{item.title}</p>
                      <p className="text-[10px] text-fg-subtle">{item.company?.name ?? "Company"} · {relativeTime(item.createdAt)}</p>
                    </Link>
                  ))}
                </Card>

                <Card title="Upcoming events">
                  {network.events.length === 0 && <p className="text-xs text-fg-muted">No upcoming events.</p>}
                  {network.events.map((event) => (
                    <div key={event.id} className="mt-2 rounded-lg border border-surface-line p-2.5">
                      <p className="text-xs font-semibold">{event.title}</p>
                      <p className="text-[10px] text-fg-subtle">{new Date(event.startsAt).toLocaleString()} · {event.location ?? "Online"}</p>
                    </div>
                  ))}
                </Card>
              </aside>
            </div>
          )}

          {tab === "network" && (
            <div className="space-y-5">
              {network.invitations.length > 0 && (
                <Card title={`Invitations (${network.invitations.length})`}>
                  <div className="grid gap-3 sm:grid-cols-2">{network.invitations.map((item) => personCard(item, "invitation"))}</div>
                </Card>
              )}
              <Card title={`Your connections (${network.friends.length})`}>
                {network.friends.length === 0 ? <EmptyState icon={<Users size={26} />} title="No connections yet" description="Find developers to follow and connect with in suggestions." /> : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{network.friends.map((item) => personCard(item, "friend"))}</div>
                )}
              </Card>
            </div>
          )}

          {tab === "suggestions" && (
            <Card title={`People you may know (${network.suggestions.length})`} subtitle="Matched to your skills, interests and career goal.">
              {network.suggestions.length === 0 ? <EmptyState icon={<UserPlus size={26} />} title="You're connected to everyone" description="More developers will appear here as the community grows." /> : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{network.suggestions.map((item) => personCard(item, "suggestion"))}</div>
              )}
            </Card>
          )}

          {tab === "opportunities" && (
            <div className="space-y-5">
              <Card title="Offers" subtitle="Applications that moved to shortlist or hire.">
                {network.offers.length === 0 ? <EmptyState icon={<Trophy size={26} />} title="No offers yet" description="Keep applying — shortlisted roles will show up here." /> : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {network.offers.map((item) => (
                      <Link key={item.id} href={`/jobs/${item.jobId}`} className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4 hover:bg-emerald-500/10">
                        <Badge tone="green">{item.status.toLowerCase()}</Badge>
                        <h3 className="mt-2 text-sm font-semibold">{item.title}</h3>
                        <p className="text-xs text-fg-muted">{item.company?.name ?? "Company"} · {item.location ?? "Remote"}</p>
                        {item.salary && <p className="mt-1 text-xs text-emerald-400">{item.salary}</p>}
                      </Link>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="Recommended opportunities" subtitle="Matched to your profile skills and interests.">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {network.opportunities.map((item) => (
                    <article key={item.id} className="rounded-xl border border-surface-line bg-surface-base/40 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="blue">{item.type.replace("_", " ").toLowerCase()}</Badge>
                        {item.companyVerified && <Badge tone="green">verified</Badge>}
                      </div>
                      <h3 className="mt-2 text-sm font-semibold">{item.title}</h3>
                      <p className="text-xs text-fg-muted">{item.companyName ?? "Confidential"} · {item.location ?? "Remote"}</p>
                      <p className="mt-2 line-clamp-2 text-xs text-fg-subtle">{item.description}</p>
                      {item.matches.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{item.matches.map((match) => <Badge key={match} tone="green">{match}</Badge>)}</div>}
                      <div className="mt-3 flex gap-2">
                        <Link className="btn-primary flex-1 justify-center px-2 py-1.5 text-xs" href={`/jobs/${item.id}`}>{item.applied ? "View application" : "View role"}</Link>
                        <Link className="btn-outline px-2 py-1.5 text-xs" href="/jobs">All jobs</Link>
                      </div>
                    </article>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {tab === "portfolio" && (
            <Card
              title="Portfolio library"
              subtitle="Photos: PNG/JPG/WebP/GIF up to 12 MB · Videos: MP4/WebM/MOV up to 150 MB · Certificates: PDF/PNG/JPG/WebP up to 20 MB."
              action={profile.isPublic
                ? <Link className="btn-outline" href={`/profile/${user.id}`}>View public profile</Link>
                : <button className="btn-outline" onClick={() => { setForm({ ...form, isPublic: true }); setEditing(true); }}>Make public</button>}
            >
              <div className="mb-4 flex flex-wrap gap-2">
                <Badge tone="violet">{media.filter((item) => item.kind === "PHOTO").length} photos</Badge>
                <Badge tone="orange">{media.filter((item) => item.kind === "VIDEO").length} videos</Badge>
                <Badge tone="green">{media.filter((item) => item.kind === "CERTIFICATE").length} certificates</Badge>
                <Badge tone="blue">{profile.isPublic ? "Visible on your public profile" : "Only visible to you"}</Badge>
              </div>
              <MediaManager
                kinds={["PHOTO", "VIDEO", "CERTIFICATE"]}
                assets={media.filter((item) => item.kind === "PHOTO" || item.kind === "VIDEO" || item.kind === "CERTIFICATE")}
                onChange={(next) => updateMedia(["PHOTO", "VIDEO", "CERTIFICATE"], next)}
              />
            </Card>
          )}

          {tab === "about" && (
            <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
              <div className="space-y-5">
                <Card title="About">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg-muted">{profile.about ?? "Add a short introduction in the profile editor."}</p>
                </Card>
                <Card title="Skills & languages">
                  <div className="flex flex-wrap gap-2">{skillList.length ? skillList.map((skill) => <Badge key={skill} tone="blue">{skill}</Badge>) : <p className="text-sm text-fg-muted">Add your skills in the profile editor.</p>}</div>
                  <p className="mt-4 text-xs uppercase tracking-wide text-fg-subtle">Languages</p>
                  <div className="mt-2 flex flex-wrap gap-2">{languageList.length ? languageList.map((language) => <Badge key={language}>{language}</Badge>) : <span className="text-sm text-fg-muted">Not added</span>}</div>
                </Card>
                {(profile.experience || educationText || certificateText || showcaseText) && (
                  <Card title="Background">
                    {profile.experience && <div><h3 className="text-xs font-semibold uppercase text-fg-subtle">Experience</h3><p className="mt-1 whitespace-pre-wrap text-sm text-fg-muted">{profile.experience}</p></div>}
                    {educationText && <div className="mt-4"><h3 className="text-xs font-semibold uppercase text-fg-subtle">Education</h3><p className="mt-1 whitespace-pre-wrap text-sm text-fg-muted">{educationText}</p></div>}
                    {certificateText && <div className="mt-4"><h3 className="text-xs font-semibold uppercase text-fg-subtle">Certificates</h3><p className="mt-1 whitespace-pre-wrap text-sm text-fg-muted">{certificateText}</p></div>}
                    {showcaseText && <div className="mt-4"><h3 className="text-xs font-semibold uppercase text-fg-subtle">Showcase</h3><p className="mt-1 whitespace-pre-wrap break-all text-sm text-brand-400">{showcaseText}</p></div>}
                  </Card>
                )}
              </div>
              <div className="space-y-5">
                <Card title="Achievements">
                  {achievements.length === 0 && <p className="text-xs text-fg-muted">No achievements yet.</p>}
                  {achievements.map((item) => <div key={item.id} className="mt-2 rounded-lg border border-surface-line p-2"><p className="text-xs font-medium">{item.label}</p><p className="text-[10px] text-fg-subtle">{item.source} · {relativeTime(item.earnedAt)}</p></div>)}
                </Card>
                <Card title="Learning goals">
                  {goals.length === 0 && <p className="text-xs text-fg-muted">No learning goals yet.</p>}
                  {goals.map((goal) => <p key={goal.id} className={cn("mt-2 text-xs", goal.completed && "text-fg-subtle line-through")}>{goal.text}</p>)}
                  <Link href="/roadmap?goal=1" className="btn-outline mt-3 w-full justify-center">Add goal</Link>
                </Card>
                <Card title="Career">
                  <p className="text-sm text-fg-muted">{user.careerGoal ?? "No career goal set."}</p>
                  <p className="mt-2 text-xs text-fg-subtle">Focus: {asTextList(user.interests).join(", ") || "not set"}</p>
                  <Link href="/jobs" className="btn-primary mt-3 w-full justify-center">Explore jobs</Link>
                </Card>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
