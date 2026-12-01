"use client";

import Link from "next/link";
import { useState } from "react";
import { post } from "@/lib/client-api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [devToken, setDevToken] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setDevToken("");
    try {
      const result = await post<{ message: string; devResetToken?: string }>("/api/auth/forgot-password", { email });
      setMessage(result.message);
      if (result.devResetToken) setDevToken(result.devResetToken);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-base px-5">
      <div className="w-full max-w-md panel p-7">
        <h1 className="text-xl font-semibold">Reset your password</h1>
        <p className="mt-1 text-sm text-fg-muted">We&apos;ll send a single-use link to your email.</p>
        {message && <p className="mt-4 rounded-lg border border-brand-500/25 bg-brand-500/10 px-3 py-2 text-sm text-brand-400">{message}</p>}
        {devToken && (
          <p className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            Development reset link: <Link className="underline" href={`/reset-password?token=${encodeURIComponent(devToken)}`}>Reset your password</Link>
          </p>
        )}
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button className="btn-primary w-full" disabled={loading}>{loading ? "Sending…" : "Send reset link"}</button>
        </form>
        <p className="mt-5 text-center text-sm"><Link href="/login" className="text-brand-400 hover:underline">Back to sign in</Link></p>
      </div>
    </main>
  );
}
