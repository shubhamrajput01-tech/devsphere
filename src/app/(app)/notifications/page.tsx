"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { api, patch, remove } from "@/lib/client-api";
import { Badge, EmptyState, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";

type Notification = {
  id: string; type: string; title: string; body: string | null; link: string | null;
  read: boolean; createdAt: string;
};
type Preferences = Record<string, boolean>;

export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[] | null>(null);
  const [preferences, setPreferences] = useState<Preferences>({});
  const [error, setError] = useState("");

  function load() {
    setError("");
    api<Notification[]>("/api/notifications?limit=50").then(setItems).catch((err) => setError(err.message));
    api<{ preferences: Preferences }>("/api/notifications/preferences").then((result) => setPreferences(result.preferences ?? {})).catch(() => undefined);
  }
  useEffect(load, []);

  async function mark(id?: string, all = false) {
    try {
      await patch("/api/notifications", id ? { id, read: true } : { all, read: true });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update notifications."); }
  }

  async function clear() {
    try {
      await remove("/api/notifications");
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not clear notifications."); }
  }

  async function togglePreference(key: string, value: boolean) {
    const previous = preferences;
    const next = { ...previous, [key]: value };
    setPreferences(next);
    try {
      await patch("/api/notifications", { preferences: next });
    } catch (err) {
      setPreferences(previous);
      setError(err instanceof Error ? err.message : "Could not save preference.");
    }
  }

  const groups: { key: string; label: string; description: string }[] = [
    { key: "follows", label: "Follows", description: "New followers and system notices" },
    { key: "connections", label: "Connections", description: "Connection requests and replies" },
    { key: "interactions", label: "Interactions", description: "Likes and comments on your posts" },
    { key: "repositories", label: "Repositories", description: "Issues and pull request activity" },
    { key: "jobs", label: "Jobs", description: "Applications and hiring updates" },
    { key: "learning", label: "Learning", description: "Roadmap and challenge progress" },
  ];

  return (
    <div className="animate-in space-y-5">
      <PageHeader title="Notifications" subtitle="Everything that happened across your workspace." actions={<>
        <button className="btn-outline" onClick={() => mark(undefined, true)}><CheckCheck size={15} />Mark all read</button>
        <button className="btn-ghost" onClick={clear}><Trash2 size={15} />Clear</button>
      </>} />
      {error && <ErrorBanner message={error} onRetry={() => { setError(""); load(); }} />}
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="panel divide-y divide-surface-line">
          {!items ? <Spinner /> : items.length === 0 ? (
            <div className="p-8"><EmptyState icon={<Bell size={28} />} title="You are all caught up" description="Notifications from across DevSphere will appear here." /></div>
          ) : items.map((item) => (
            <button key={item.id} onClick={() => mark(item.id)} className={cn("flex w-full gap-3 p-4 text-left transition-colors hover:bg-surface-hover", !item.read && "bg-brand-500/5")}>
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-brand-400"><Bell size={14} /></div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">{item.title}</p><Badge>{item.type.toLowerCase()}</Badge>{!item.read && <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />}</div>
                {item.body && <p className="mt-1 text-sm text-fg-muted">{item.body}</p>}
                <p className="mt-1 text-xs text-fg-subtle">{relativeTime(item.createdAt)}</p>
              </div>
              {item.link && <Link href={item.link} className="self-center text-xs text-brand-400 hover:underline" onClick={(event) => event.stopPropagation()}>Open</Link>}
            </button>
          ))}
        </div>
        <aside className="panel h-fit p-4">
          <h2 className="card-title">Preferences</h2>
          <div className="mt-3 space-y-3">
            {groups.map((group) => (
              <label key={group.key} className="flex items-start justify-between gap-3">
                <span><span className="block text-xs font-medium">{group.label}</span><span className="block text-[11px] text-fg-subtle">{group.description}</span></span>
                <input type="checkbox" className="mt-0.5" checked={preferences[group.key] !== false} onChange={(event) => togglePreference(group.key, event.target.checked)} />
              </label>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
