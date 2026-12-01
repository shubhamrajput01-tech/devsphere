import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomToken } from "@/lib/auth";

type Provider = "github" | "google";

const CONFIG: Record<Provider, { auth: string; scope: string; clientId?: string }> = {
  github: {
    auth: "https://github.com/login/oauth/authorize",
    scope: "read:user user:email",
    clientId: process.env.GITHUB_CLIENT_ID,
  },
  google: {
    auth: "https://accounts.google.com/o/oauth2/v2/auth",
    scope: "openid email profile",
    clientId: process.env.GOOGLE_CLIENT_ID,
  },
};

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  const config = CONFIG[provider as Provider];
  if (!config?.clientId) {
    return NextResponse.redirect(new URL("/login?error=oauth_unavailable", request.url));
  }
  const state = randomToken(16);
  const url = new URL(config.auth);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", `${process.env.NEXT_PUBLIC_APP_URL || request.url.split("/api")[0]}/api/auth/oauth/${provider}/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.scope);
  url.searchParams.set("state", state);
  if (provider === "google") url.searchParams.set("prompt", "select_account");

  const store = await cookies();
  store.set("devsphere_oauth_state", state, { httpOnly: true, sameSite: "lax", maxAge: 300, path: "/" });
  return NextResponse.redirect(url);
}
