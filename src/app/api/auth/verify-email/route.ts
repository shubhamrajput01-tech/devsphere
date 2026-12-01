import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, sha256, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { token } = (await request.json()) as { token?: string };
    if (!token) throw new ApiError("Missing verification token.", 400);
    const record = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.type !== "EMAIL_VERIFY" || record.expiresAt < new Date()) {
      throw new ApiError("This verification link is invalid or has expired.", 400);
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } }),
      prisma.verificationToken.delete({ where: { id: record.id } }),
    ]);
    return success({ message: "Email verified." });
  } catch (error) {
    return errorResponse(error);
  }
}
