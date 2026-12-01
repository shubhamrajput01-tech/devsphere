import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, hashPassword, requireUser, success, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { passwordChangeSchema } from "@/lib/validations";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = passwordChangeSchema.parse(await request.json());
    const record = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
    if (!record || !(await verifyPassword(input.currentPassword, record.passwordHash))) {
      throw new ApiError("Current password is incorrect.", 400);
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.newPassword) } }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);
    return success({ message: "Password changed. Please sign in again." });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "New password must be at least 8 characters." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
