import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/utils";
import { z } from "zod";

export async function GET(request: Request) {
  const user = await requireUser();
  const limit = Math.min(50, Number(new URL(request.url).searchParams.get("limit") || 30));
  const items = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return success(items);
}

const patchSchema = z.object({
  id: z.string().optional(),
  all: z.boolean().optional(),
  read: z.boolean().default(true),
  preferences: z.record(z.string(), z.boolean()).optional(),
});

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = patchSchema.parse(await request.json());
    if (input.preferences) {
      const current = await prisma.notificationPreference.findUnique({ where: { userId: user.id } });
      const flags = { ...parseJson<Record<string, boolean>>(current?.flags, {}), ...input.preferences };
      await prisma.notificationPreference.upsert({
        where: { userId: user.id },
        create: { userId: user.id, flags: JSON.stringify(flags) },
        update: { flags: JSON.stringify(flags) },
      });
      return success({ preferences: flags });
    }
    if (input.all) {
      await prisma.notification.updateMany({ where: { userId: user.id }, data: { read: input.read } });
    } else if (input.id) {
      await prisma.notification.updateMany({ where: { id: input.id, userId: user.id }, data: { read: input.read } });
    } else {
      throw new Error("Provide an id or all=true.");
    }
    return success({ updated: true });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid notification update." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE() {
  const user = await requireUser();
  await prisma.notification.deleteMany({ where: { userId: user.id } });
  return success({ cleared: true });
}
