"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Braces } from "lucide-react";
import { api, post } from "@/lib/client-api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState<{ github: boolean; google: boolean }>({ github: false, google: false });

  useEffect(() => {
    api<{ github: boolean; google: boolean }>("/api/auth/providers").then(setProviders).catch(() => {});
    const message = new URLSearchParams(window.location.search).get("error");
    if (message) setError(message === "oauth_unavailable" ? "That sign-in provider is not configured." : "Sign-in could not be completed.");
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await post("/api/auth/login", { email, password });
      const me = await api<{ user: { onboarded: boolean } }>("/api/auth/me");
      router.push(me.user?.onboarded ? "/dashboard" : "/onboarding");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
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
          <h1 className="text-2xl font-bold tracking-tight">Welcome <span className="gradient-text">back</span></h1>
          <p className="mt-1 text-sm text-fg-muted">Sign in to continue to your workspace.</p>
          {error && <div className="mt-4 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</div>}
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="label" htmlFor="password">Password</label>
                <Link href="/forgot-password" className="mb-1.5 text-xs text-brand-400 hover:underline">Forgot password?</Link>
              </div>
              <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button className="btn-primary w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
          </form>
          {(providers.github || providers.google) && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-fg-subtle"><span className="h-px flex-1 bg-surface-line" />or continue with<span className="h-px flex-1 bg-surface-line" /></div>
              <div className="grid grid-cols-2 gap-2">
                {providers.github && <button type="button" className="btn-outline" onClick={() => { window.location.href = "/api/auth/oauth/github"; }}>GitHub</button>}
                {providers.google && <button type="button" className="btn-outline" onClick={() => { window.location.href = "/api/auth/oauth/google"; }}>Google</button>}
              </div>
            </>
          )}
        </div>
        <p className="mt-5 text-center text-sm text-fg-muted">
          New here? <Link href="/register" className="text-brand-400 hover:underline">Create an account</Link>
        </p>
      </div>
    </main>
  );
}
