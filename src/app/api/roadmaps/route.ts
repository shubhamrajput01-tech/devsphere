import { NextResponse } from "next/server";
import { errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireUser();
    const roadmaps = await prisma.roadmap.findMany({
      orderBy: { title: "asc" },
      include: {
        lessons: { select: { id: true } },
        users: { where: { userId: user.id }, select: { id: true, lastLessonId: true } },
      },
    });
    const completed = await prisma.userProgress.groupBy({ by: ["roadmapId"], where: { userId: user.id }, _count: { _all: true } });
    const completedMap = new Map(completed.map((item) => [item.roadmapId, item._count._all]));
    return success(roadmaps.map((roadmap) => ({
      id: roadmap.id,
      slug: roadmap.slug,
      title: roadmap.title,
      description: roadmap.description,
      pathType: roadmap.pathType,
      color: roadmap.color,
      total: roadmap.lessons.length,
      completed: completedMap.get(roadmap.id) ?? 0,
      enrolled: roadmap.users.length > 0,
      lastLessonId: roadmap.users[0]?.lastLessonId ?? null,
    })));
  } catch (error) {
    return errorResponse(error);
  }
}
