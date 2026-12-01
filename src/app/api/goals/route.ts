import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

export async function GET() {
  try {
    const user = await requireUser();
    return success(await prisma.learningGoal.findMany({ where: { userId: user.id }, orderBy: [{ completed: "asc" }, { createdAt: "desc" }] }));
  } catch (error) {
    return errorResponse(error);
  }
}

const schema = z.object({
  text: z.string().trim().min(1).max(300),
  targetDate: z.string().datetime().optional().nullable(),
  completed: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = schema.parse(await request.json());
    const goal = await prisma.learningGoal.create({
      data: { userId: user.id, text: input.text, targetDate: input.targetDate ? new Date(input.targetDate) : null, completed: input.completed ?? false },
    });
    return success(goal, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Write a goal of at most 300 characters." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
