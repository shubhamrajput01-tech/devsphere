"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { post } from "@/lib/client-api";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      await post("/api/auth/reset-password", { token, password });
      setMessage("Password updated. Redirecting to sign in…");
      setTimeout(() => router.push("/login"), 1200);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-base px-5">
      <div className="w-full max-w-md panel p-7">
        <h1 className="text-xl font-semibold">Choose a new password</h1>
        {message && <p className="mt-4 text-sm text-brand-400">{message}</p>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="label" htmlFor="password">New password</label>
            <input id="password" type="password" minLength={8} className="input" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <button className="btn-primary w-full" disabled={loading || !token}>{loading ? "Updating…" : "Update password"}</button>
        </form>
        <p className="mt-5 text-center text-sm"><Link href="/login" className="text-brand-400 hover:underline">Back to sign in</Link></p>
      </div>
    </main>
  );
}
