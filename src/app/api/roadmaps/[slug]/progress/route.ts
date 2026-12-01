import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { NextResponse } from "next/server";
import { z } from "zod";

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { slug } = await context.params;
    const roadmap = await prisma.roadmap.findUnique({ where: { slug } });
    if (!roadmap) throw new Error("Roadmap not found.");
    const enrollment = await prisma.userRoadmap.upsert({
      where: { userId_roadmapId: { userId: user.id, roadmapId: roadmap.id } },
      create: { userId: user.id, roadmapId: roadmap.id },
      update: {},
    });
    await notify(user.id, "LEARNING", "Roadmap started", `You enrolled in ${roadmap.title}.`, `/roadmap/${roadmap.slug}`);
    return success(enrollment, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

const progressSchema = z.object({ lessonId: z.string(), completed: z.boolean().default(true) });

export async function PATCH(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { slug } = await context.params;
    const roadmap = await prisma.roadmap.findUnique({ where: { slug } });
    if (!roadmap) throw new Error("Roadmap not found.");
    const input = progressSchema.parse(await request.json());
    const lesson = await prisma.lesson.findFirst({ where: { id: input.lessonId, roadmapId: roadmap.id } });
    if (!lesson) throw new Error("Lesson not found.");

    if (input.completed) {
      await prisma.userProgress.upsert({
        where: { userId_lessonId: { userId: user.id, lessonId: lesson.id } },
        create: { userId: user.id, lessonId: lesson.id, roadmapId: roadmap.id },
        update: {},
      });
    } else {
      await prisma.userProgress.deleteMany({ where: { userId: user.id, lessonId: lesson.id } });
    }
    await prisma.userRoadmap.update({
      where: { userId_roadmapId: { userId: user.id, roadmapId: roadmap.id } },
      data: { lastLessonId: lesson.id },
    }).catch(() => undefined);
    return success({ lessonId: lesson.id, completed: input.completed });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid progress update." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
