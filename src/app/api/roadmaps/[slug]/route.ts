import { NextResponse } from "next/server";
import { errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const user = await requireUser();
    const { slug } = await context.params;
    const roadmap = await prisma.roadmap.findUnique({
      where: { slug },
      include: { lessons: { orderBy: { order: "asc" } } },
    });
    if (!roadmap) return NextResponse.json({ error: { message: "Roadmap not found." } }, { status: 404 });
    const [enrollment, completed] = await Promise.all([
      prisma.userRoadmap.findUnique({ where: { userId_roadmapId: { userId: user.id, roadmapId: roadmap.id } } }),
      prisma.userProgress.findMany({ where: { userId: user.id, roadmapId: roadmap.id }, select: { lessonId: true } }),
    ]);
    const completedIds = new Set(completed.map((item) => item.lessonId));
    return success({
      ...roadmap,
      enrolled: Boolean(enrollment),
      lastLessonId: enrollment?.lastLessonId ?? null,
      lessons: roadmap.lessons.map((lesson) => ({ ...lesson, completed: completedIds.has(lesson.id) })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
