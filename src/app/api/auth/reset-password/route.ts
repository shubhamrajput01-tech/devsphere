import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, hashPassword, sha256, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = schema.parse(await request.json());
    const record = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(input.token) } });
    if (!record || record.type !== "PASSWORD_RESET" || record.expiresAt < new Date()) {
      throw new ApiError("This reset link is invalid or has expired.", 400);
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash: await hashPassword(input.password) } }),
      prisma.verificationToken.delete({ where: { id: record.id } }),
      prisma.session.deleteMany({ where: { userId: record.userId } }),
    ]);
    return success({ message: "Password updated. You can sign in now." });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Password must be at least 8 characters." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
