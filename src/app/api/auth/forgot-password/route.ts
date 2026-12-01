import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, clientIp, errorResponse, randomToken, rateLimit, sha256, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendMail, mailFallbackEnabled } from "@/lib/email";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`forgot:${clientIp(request)}`, 5, 15 * 60 * 1000);
    const { email } = (await request.json()) as { email?: string };
    const normalized = String(email || "").trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: normalized } });
    if (user) {
      const token = randomToken();
      await prisma.verificationToken.create({
        data: { tokenHash: sha256(token), userId: user.id, type: "PASSWORD_RESET", expiresAt: new Date(Date.now() + 3600000) },
      });
      const resetUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/reset-password?token=${token}`;
      await sendMail(normalized, "Reset your DevSphere password", `Reset your password: ${resetUrl}`);
      if (mailFallbackEnabled()) console.info(`[DevSphere] Password reset token for ${normalized}: ${token}`);
    }
    return success({ message: "If that account exists, a reset link has been sent." });
  } catch (error) {
    return errorResponse(error instanceof ApiError ? error : error);
  }
}
