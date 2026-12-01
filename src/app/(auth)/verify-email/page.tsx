"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/client-api";

export default function VerifyEmailPage() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const attempted = useRef("");

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("token") || "";
    setToken(value);
    if (value && attempted.current !== value) {
      attempted.current = value;
      void verify(value);
    }
  }, []);

  async function verify(value: string) {
    setStatus("loading");
    try {
      const result = await post<{ message: string }>("/api/auth/verify-email", { token: value });
      setMessage(result.message);
      setStatus("done");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Verification failed.");
      setStatus("error");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-base px-5">
      <div className="w-full max-w-md panel p-7 text-center">
        <h1 className="text-xl font-semibold">Email verification</h1>
        <p className="mt-4 text-sm text-fg-muted">
          {status === "idle" && "No verification token found in this link."}
          {status === "loading" && "Verifying your email…"}
          {status === "done" && message}
          {status === "error" && message}
        </p>
        {token && <p className="mt-3 break-all text-[11px] text-fg-subtle">Token: <code className="mono">{token}</code></p>}
        {status === "error" && (
          <button className="btn-outline mt-4" disabled={!token} onClick={() => void verify(token)}>Retry verification</button>
        )}
        <Link href="/dashboard" className="btn-primary mt-6">Go to workspace</Link>
      </div>
    </main>
  );
}
