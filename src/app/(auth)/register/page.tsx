"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Braces } from "lucide-react";
import { api, post } from "@/lib/client-api";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "DEVELOPER" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [devToken, setDevToken] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await post<{ devVerifyToken?: string }>("/api/auth/register", form);
      if (result.devVerifyToken) {
        setDevToken(result.devVerifyToken);
        router.push(`/verify-email?token=${encodeURIComponent(result.devVerifyToken)}`);
        router.refresh();
        return;
      }
      const me = await api<{ user: { onboarded: boolean } }>("/api/auth/me");
      router.push(me.user?.onboarded ? "/dashboard" : "/onboarding");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-surface-base px-5 py-12">
      <div className="pointer-events-none absolute -left-24 top-16 h-80 w-80 rounded-full bg-brand-500/[0.07] blur-[110px]" />
      <div className="pointer-events-none absolute -right-24 bottom-10 h-80 w-80 rounded-full bg-accent-500/[0.05] blur-[110px]" />
      <div className="relative w-full max-w-md">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2.5 text-lg font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 via-brand-500 to-accent-500 text-white shadow-glow"><Braces size={18} /></span>
          Dev<span className="gradient-text">Sphere</span>
        </Link>
        <div className="panel shine overflow-hidden p-7">
          <h1 className="text-2xl font-bold tracking-tight">Create your <span className="gradient-text">account</span></h1>
          <p className="mt-1 text-sm text-fg-muted">Your workspace, practice history and projects start here.</p>
          {error && <div className="mt-4 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</div>}
          {devToken && (
            <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              Development preview — verification token: <code className="mono">{devToken}</code> · <Link className="underline" href={`/verify-email?token=${encodeURIComponent(devToken)}`}>Verify now</Link>
            </div>
          )}
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div>
              <label className="label" htmlFor="name">Full name</label>
              <input id="name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
            </div>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" className="input" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
              <p className="mt-1 text-xs text-fg-subtle">At least 8 characters. Stored as a salted hash.</p>
            </div>
            <div>
              <label className="label" htmlFor="role">I am a</label>
              <select id="role" className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="DEVELOPER">Developer / Student</option>
                <option value="RECRUITER">Recruiter</option>
              </select>
            </div>
            <button className="btn-primary w-full" disabled={loading}>{loading ? "Creating account…" : "Create account"}</button>
          </form>
        </div>
        <p className="mt-5 text-center text-sm text-fg-muted">
          Already have an account? <Link href="/login" className="text-brand-400 hover:underline">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
