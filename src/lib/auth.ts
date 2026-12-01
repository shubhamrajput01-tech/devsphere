import { createHash } from "node:crypto";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./db";

export const SESSION_COOKIE = "devsphere_session";
const SESSION_DAYS = 7;
const secret = new TextEncoder().encode(
  process.env.AUTH_SECRET || "dev-only-secret-change-me",
);

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400, publicCode?: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
    if (publicCode) (this as ApiError & { code?: string }).code = publicCode;
  }
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32) {
  return createHash("sha256")
    .update(crypto.randomUUID() + Date.now() + Math.random())
    .digest("hex")
    .slice(0, bytes * 2);
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  onboarded: boolean;
  emailVerified: boolean;
  skillLevel?: string | null;
  goals?: string | null;
  preferredLanguage?: string | null;
  careerGoal?: string | null;
};

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret);

  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86400000),
    },
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }
  store.delete(SESSION_COOKIE);
}

type BackendSessionUser = {
  id?: unknown;
  email?: unknown;
  name?: unknown;
  role?: unknown;
  avatarUrl?: unknown;
  onboarded?: unknown;
  emailVerified?: unknown;
  skillLevel?: unknown;
  goals?: unknown;
  preferredLanguage?: unknown;
  careerGoal?: unknown;
};

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const apiBase = (process.env.PYTHON_API_URL || "http://127.0.0.1:8001").replace(/\/$/, "");
  try {
    const response = await fetch(`${apiBase}/api/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = await response.json() as { data?: { user?: BackendSessionUser | null } };
    const u = body.data?.user;
    if (!u || typeof u.id !== "string") return null;
    return {
      id: u.id,
      email: String(u.email ?? ""),
      name: String(u.name ?? ""),
      role: String(u.role ?? "DEVELOPER"),
      avatarUrl: textOrNull(u.avatarUrl),
      onboarded: Boolean(u.onboarded),
      emailVerified: Boolean(u.emailVerified),
      skillLevel: textOrNull(u.skillLevel),
      goals: textOrNull(u.goals),
      preferredLanguage: textOrNull(u.preferredLanguage),
      careerGoal: textOrNull(u.careerGoal),
    };
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) throw new ApiError("You must be signed in.", 401);
  return user;
}

export async function requireRecruiter(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "RECRUITER") {
    throw new ApiError("Recruiter access required.", 403);
  }
  return user;
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!host) return;
  if (origin && !origin.includes(host)) {
    throw new ApiError("Invalid request origin.", 403);
  }
}

const rateBucket = new Map<string, { count: number; reset: number }>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const entry = rateBucket.get(key);
  if (!entry || entry.reset < now) {
    rateBucket.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  if (entry.count >= limit) {
    throw new ApiError("Too many requests. Please try again shortly.", 429);
  }
  entry.count++;
  if (rateBucket.size > 5000) {
    for (const [k, v] of rateBucket) if (v.reset < now) rateBucket.delete(k);
  }
}

export function clientIp(request: Request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}

export function errorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: { message: error.message, code: error.name } },
      { status: error.status },
    );
  }
  console.error(error);
  return NextResponse.json(
    { error: { message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

export function success<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}
