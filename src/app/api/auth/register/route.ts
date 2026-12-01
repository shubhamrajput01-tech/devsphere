import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, createSession, errorResponse, hashPassword, randomToken, rateLimit, clientIp, sha256, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendMail, mailFallbackEnabled } from "@/lib/email";
import { registerSchema } from "@/lib/validations";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`register:${clientIp(request)}`, 8, 60 * 60 * 1000);
    const input = registerSchema.parse(await request.json());
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new ApiError("An account with this email already exists.", 409);

    const rawToken = randomToken();
    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: input.role,
        verificationTokens: {
          create: { tokenHash: sha256(rawToken), type: "EMAIL_VERIFY", expiresAt: new Date(Date.now() + 86400000) },
        },
        notificationPref: { create: { flags: JSON.stringify({}) } },
      },
    });

    const verifyUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/verify-email?token=${rawToken}`;
    await sendMail(input.email, "Verify your DevSphere account", `Verify your email: ${verifyUrl}`);
    await createSession(user.id);

    return success(
      {
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        onboarded: user.onboarded,
        ...(mailFallbackEnabled() ? { devVerifyToken: rawToken } : {}),
      },
      201,
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Please check the form fields." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
