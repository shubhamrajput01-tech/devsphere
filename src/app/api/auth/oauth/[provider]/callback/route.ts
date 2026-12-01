import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSession, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";

type Provider = "github" | "google";

async function profileFor(provider: Provider, code: string, request: Request) {
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin}/api/auth/oauth/${provider}/callback`;

  if (provider === "github") {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const token = (await tokenRes.json()) as { access_token?: string };
    if (!token.access_token) throw new Error("GitHub token exchange failed.");
    const headers = { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json" };
    const userRes = await fetch("https://api.github.com/user", { headers });
    const user = (await userRes.json()) as { login?: string; name?: string; email?: string; avatar_url?: string };
    let email = user.email;
    if (!email) {
      const emailsRes = await fetch("https://api.github.com/user/emails", { headers });
      const emails = (await emailsRes.json()) as { email: string; primary: boolean; verified: boolean }[];
      email = emails.find((item) => item.primary)?.email ?? emails.find((item) => item.verified)?.email;
    }
    if (!email) throw new Error("GitHub account has no verified email.");
    return { email, name: user.name || user.login || "Developer", avatarUrl: user.avatar_url ?? null, github: `https://github.com/${user.login}` };
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) throw new Error("Google token exchange failed.");
  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  const user = (await userRes.json()) as { email?: string; name?: string; picture?: string; email_verified?: boolean };
  if (!user.email || !user.email_verified) throw new Error("Google email is not verified.");
  return { email: user.email, name: user.name || "Developer", avatarUrl: user.picture ?? null, github: null };
}

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const store = await cookies();
  const saved = store.get("devsphere_oauth_state")?.value;
  store.delete("devsphere_oauth_state");

  if (!code || !state || !saved || state !== saved || (provider !== "github" && provider !== "google")) {
    return NextResponse.redirect(new URL("/login?error=oauth_failed", request.url));
  }

  try {
    const profile = await profileFor(provider, code, request);
    let user = await prisma.user.findUnique({ where: { email: profile.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: profile.email,
          name: profile.name,
          avatarUrl: profile.avatarUrl,
          passwordHash: await hashPassword(crypto.randomUUID()),
          emailVerified: true,
          notificationPref: { create: { flags: "{}" } },
          profile: {
            create: {
              headline: "Developer",
              github: profile.github,
              skills: "[]",
              languages: "[]",
            },
          },
        },
      });
    } else if (!user.emailVerified) {
      await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } });
    }
    await createSession(user.id);
    return NextResponse.redirect(new URL(user.onboarded ? "/dashboard" : "/onboarding", request.url));
  } catch (error) {
    console.error("OAuth callback failed", error);
    return NextResponse.redirect(new URL("/login?error=oauth_failed", request.url));
  }
}
