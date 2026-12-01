"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, KeyRound, Shield, Trash2, User } from "lucide-react";
import { api, patch, post, remove } from "@/lib/client-api";
import { Badge, ErrorBanner, Spinner } from "@/components/ui";
import { AvatarUploader } from "@/components/media-uploader";
import { cn } from "@/lib/utils";

type Account = { id: string; name: string; email: string; avatarUrl: string | null; emailVerified: boolean };
type MeResponse = { user: Account | null };
type Preferences = Record<string, boolean>;

export default function SettingsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"account" | "notifications" | "security">("account");
  const [account, setAccount] = useState<Account | null>(null);
  const [preferences, setPreferences] = useState<Preferences>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountForm, setAccountForm] = useState({ name: "", email: "", avatarUrl: "" });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "" });
  const [deleteConfirm, setDeleteConfirm] = useState("");

  async function load() {
    try {
      const result = await api<MeResponse>("/api/auth/me");
      if (!result.user) throw new Error("Your account could not be found.");
      setAccount(result.user);
      setAccountForm({ name: result.user.name, email: result.user.email, avatarUrl: result.user.avatarUrl ?? "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your account.");
    }
    api<{ preferences: Preferences }>("/api/notifications/preferences").then((result) => setPreferences(result.preferences ?? {})).catch(() => undefined);
  }
  useEffect(() => {
    void load();
  }, []);

  async function saveAccount() {
    try {
      const payload: Record<string, string> = { name: accountForm.name, email: accountForm.email };
      if (accountForm.avatarUrl.trim()) payload.avatarUrl = accountForm.avatarUrl.trim();
      await patch("/api/account", payload);
      setNotice("Account saved.");
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save account."); }
  }

  function handleAvatarUploaded(url: string) {
    setAccount((current) => current ? { ...current, avatarUrl: url } : current);
    setAccountForm((current) => ({ ...current, avatarUrl: url }));
    setNotice("Profile picture updated.");
  }

  async function handleAvatarRemoved() {
    try {
      await patch("/api/account", { avatarUrl: "" });
      setAccount((current) => current ? { ...current, avatarUrl: null } : current);
      setAccountForm((current) => ({ ...current, avatarUrl: "" }));
      setNotice("Profile picture removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove profile picture.");
    }
  }

  async function changePassword() {
    try {
      const result = await post<{ message: string }>("/api/account/password", passwordForm);
      setNotice(result.message);
      setPasswordForm({ currentPassword: "", newPassword: "" });
      setTimeout(() => router.push("/login"), 1200);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not change password."); }
  }

  async function togglePreference(key: string, value: boolean) {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    try {
      await patch("/api/notifications", { preferences: next });
    } catch (err) {
      setPreferences(preferences);
      setError(err instanceof Error ? err.message : "Could not update notification preferences.");
    }
  }

  async function deleteAccount() {
    if (deleteConfirm !== "DELETE") return;
    try {
      await remove("/api/account");
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete account.");
    }
  }

  if (error && !account) return <ErrorBanner message={error} onRetry={() => { setError(""); void load(); }} />;
  if (!account) return <Spinner />;

  const tabs = [
    { id: "account", label: "Account", icon: User },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "security", label: "Security", icon: Shield },
  ] as const;

  return (
    <div className="animate-in space-y-5">
      <div><h1 className="text-xl font-semibold tracking-tight">Settings</h1><p className="mt-1 text-sm text-fg-muted">Manage your account and workspace.</p></div>
      {error && <ErrorBanner message={error} onRetry={() => setError("")} />}
      {notice && <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400">{notice}</div>}
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <div className="panel h-fit p-3">
          {tabs.map((item) => (
            <button key={item.id} onClick={() => setTab(item.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs", tab === item.id ? "bg-brand-500/10 text-brand-400" : "text-fg-muted hover:bg-surface-hover")}>
              <item.icon size={14} />{item.label}
            </button>
          ))}
        </div>
        <div className="space-y-5">
          {tab === "account" && (
            <section className="panel space-y-4 p-5">
              <h2 className="card-title">Account details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="label">Name</label><input className="input" value={accountForm.name} onChange={(event) => setAccountForm({ ...accountForm, name: event.target.value })} /></div>
                <div><label className="label">Email</label><input className="input" type="email" value={accountForm.email} onChange={(event) => setAccountForm({ ...accountForm, email: event.target.value })} /></div>
                <div className="sm:col-span-2"><label className="label">Profile picture</label><AvatarUploader url={account.avatarUrl} name={account.name} onUploaded={handleAvatarUploaded} onRemoved={() => void handleAvatarRemoved()} /></div>
              </div>
              <div className="flex items-center gap-2"><Badge tone={account.emailVerified ? "green" : "orange"}>{account.emailVerified ? "Email verified" : "Email not verified"}</Badge></div>
              <button className="btn-primary" onClick={saveAccount}>Save changes</button>
            </section>
          )}

          {tab === "notifications" && (
            <section className="panel p-5">
              <h2 className="card-title">Notification channels</h2>
              <div className="mt-4 space-y-3">
                {[
                  ["follows", "Follows", "New followers and system notices"],
                  ["connections", "Connections", "Connection requests and replies"],
                  ["interactions", "Interactions", "Likes and comments on your posts"],
                  ["repositories", "Repositories", "Issues and pull request activity"],
                  ["jobs", "Jobs", "Applications and hiring updates"],
                  ["learning", "Learning", "Roadmap and challenge progress"],
                ].map(([key, label, description]) => (
                  <label key={key} className="flex items-center justify-between gap-3 rounded-lg border border-surface-line p-3">
                    <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-fg-muted">{description}</span></span>
                    <input type="checkbox" checked={preferences[key] !== false} onChange={(event) => togglePreference(key, event.target.checked)} />
                  </label>
                ))}
              </div>
            </section>
          )}

          {tab === "security" && (
            <>
              <section className="panel space-y-4 p-5">
                <h2 className="card-title flex items-center gap-2"><KeyRound size={15} />Change password</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className="label">Current password</label><input className="input" type="password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} /></div>
                  <div><label className="label">New password</label><input className="input" type="password" value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} /></div>
                </div>
                <button className="btn-primary" onClick={changePassword} disabled={!passwordForm.currentPassword || passwordForm.newPassword.length < 8}>Update password</button>
              </section>
              <section className="panel space-y-3 border-rose-500/25 p-5">
                <h2 className="card-title flex items-center gap-2 text-rose-400"><Trash2 size={15} />Delete account</h2>
                <p className="text-sm text-fg-muted">This permanently removes your profile, projects, repositories, posts, applications and progress. Type <strong>DELETE</strong> to confirm.</p>
                <div className="flex gap-2"><input className="input" value={deleteConfirm} onChange={(event) => setDeleteConfirm(event.target.value)} placeholder="DELETE" /><button className="btn-danger" onClick={deleteAccount} disabled={deleteConfirm !== "DELETE"}>Delete account</button></div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
