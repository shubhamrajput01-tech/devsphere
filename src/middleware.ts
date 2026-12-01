import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const raw = process.env.PYTHON_API_URL || "http://127.0.0.1:8001";
    const base = /^https?:\/\//.test(raw) ? raw : `http://${raw}`;
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, base);
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
