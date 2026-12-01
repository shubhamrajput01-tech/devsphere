import { NextResponse } from "next/server";
import { assertSameOrigin, clientIp, createSession, errorResponse, rateLimit, success, verifyPassword, ApiError } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loginSchema } from "@/lib/validations";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`login:${clientIp(request)}`, 20, 15 * 60 * 1000);
    const input = loginSchema.parse(await request.json());
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new ApiError("Incorrect email or password.", 401);
    }
    await createSession(user.id);
    return success({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      onboarded: user.onboarded,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Enter a valid email and password." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
