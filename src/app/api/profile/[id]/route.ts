import { ApiError, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireUser();
    const { id } = await context.params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true, name: true, avatarUrl: true, role: true, createdAt: true,
        skillLevel: true, interests: true, careerGoal: true,
        profile: true,
      },
    });
    if (!user) throw new ApiError("Developer not found.", 404);
    if (!user.profile?.isPublic && user.id !== viewer.id) throw new ApiError("This profile is private.", 403);
    const [achievements, media, repositories, submissions, posts, following, followers] = await Promise.all([
      prisma.achievement.findMany({ where: { userId: id }, orderBy: { earnedAt: "desc" } }),
      prisma.mediaAsset.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" } }),
      prisma.repository.findMany({ where: { ownerId: id, visibility: "PUBLIC" }, orderBy: { updatedAt: "desc" }, take: 8, select: { id: true, name: true, description: true, _count: { select: { commits: true } } } }),
      prisma.submission.findMany({ where: { userId: id, verdict: "AC" }, orderBy: { createdAt: "desc" }, take: 8, include: { problem: { select: { title: true, slug: true, difficulty: true } } } }),
      prisma.post.findMany({ where: { authorId: id }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, body: true, createdAt: true } }),
      prisma.follow.count({ where: { followerId: id } }),
      prisma.follow.count({ where: { followingId: id } }),
    ]);
    return success({ user, achievements, media, repositories, submissions, posts, counts: { following, followers } });
  } catch (error) {
    return errorResponse(error);
  }
}
