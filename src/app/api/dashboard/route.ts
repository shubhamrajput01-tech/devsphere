import { requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { recommendProblems } from "@/lib/recommend";
import { parseJson } from "@/lib/utils";

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function GET() {
  const user = await requireUser();
  const [submissions, projects, repositories, roadmaps, goals, following, events, profile, completedLessons] = await Promise.all([
    prisma.submission.findMany({
      where: { userId: user.id },
      select: { createdAt: true, verdict: true, language: true, problemId: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.project.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" }, take: 5 }),
    prisma.repository.findMany({ where: { ownerId: user.id }, orderBy: { updatedAt: "desc" }, take: 5, include: { _count: { select: { commits: true, issues: true } } } }),
    prisma.userRoadmap.findMany({
      where: { userId: user.id },
      include: {
        roadmap: { include: { lessons: { select: { id: true, title: true, order: true } }, _count: { select: { lessons: true } } } },
      },
    }),
    prisma.learningGoal.findMany({ where: { userId: user.id, completed: false }, take: 3 }),
    prisma.follow.findMany({ where: { followerId: user.id }, select: { followingId: true } }),
    prisma.event.findMany({ where: { startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, take: 3 }),
    prisma.profile.findUnique({ where: { userId: user.id } }),
    prisma.userProgress.findMany({ where: { userId: user.id }, select: { lessonId: true } }),
  ]);

  const accepted = submissions.filter((item) => item.verdict === "ACCEPTED").length;
  const solved = new Set(submissions.filter((item) => item.verdict === "ACCEPTED").map((item) => item.problemId)).size;
  const accuracy = submissions.length ? Math.round((accepted / submissions.length) * 100) : 0;

  const activity = new Map<string, number>();
  for (const submission of submissions) {
    const key = dayKey(submission.createdAt);
    activity.set(key, (activity.get(key) ?? 0) + 1);
  }

  const heatmap: { date: string; count: number }[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = 363; i >= 0; i--) {
    const day = new Date(today.getTime() - i * 86400000);
    const key = dayKey(day);
    heatmap.push({ date: key, count: activity.get(key) ?? 0 });
  }

  let streak = 0;
  const cursor = new Date(today);
  if (!activity.has(dayKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (activity.has(dayKey(cursor))) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const languagesMap = new Map<string, number>();
  for (const submission of submissions) languagesMap.set(submission.language, (languagesMap.get(submission.language) ?? 0) + 1);

  const completedByRoadmap = await prisma.userProgress.groupBy({
    by: ["roadmapId"],
    where: { userId: user.id },
    _count: { _all: true },
  });
  const completedMap = new Map(completedByRoadmap.map((item) => [item.roadmapId, item._count._all]));

  const completedLessonIds = new Set(completedLessons.map((item) => item.lessonId));
  const progress = roadmaps.map((item) => {
    const lessons = [...item.roadmap.lessons].sort((a, b) => a.order - b.order);
    const done = completedMap.get(item.roadmapId) ?? 0;
    const next = lessons.find((lesson) => !completedLessonIds.has(lesson.id));
    return {
      id: item.roadmap.id,
      slug: item.roadmap.slug,
      title: item.roadmap.title,
      color: item.roadmap.color,
      completed: done,
      total: lessons.length,
      nextLesson: next ? { id: next.id, title: next.title } : null,
    };
  });

  const followedIds = following.map((item) => item.followingId);
  const feed = followedIds.length
    ? await prisma.post.findMany({
        where: { authorId: { in: followedIds } },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { author: { select: { id: true, name: true, avatarUrl: true, profile: { select: { headline: true } } } }, _count: { select: { likes: true, comments: true } } },
      })
    : [];

  const recommendations = await recommendProblems(user.id, 4);
  const daily = await prisma.codingProblem.findFirst({
    where: { isDaily: true },
    select: { slug: true, title: true, difficulty: true, topics: true },
  });

  const achievements = await prisma.achievement.findMany({
    where: { userId: user.id },
    orderBy: { earnedAt: "desc" },
    take: 5,
  });

  return success({
    user: { name: user.name, role: user.role, careerGoal: user.careerGoal, skillLevel: user.skillLevel, goals: user.goals, preferredLanguage: user.preferredLanguage, emailVerified: user.emailVerified },
    profile: profile ? { headline: profile.headline, skills: parseJson<string[]>(profile.skills, []) } : null,
    stats: {
      solved,
      submissions: submissions.length,
      streak,
      accuracy,
      languages: [...languagesMap.entries()].map(([language, count]) => ({ language, count })).sort((a, b) => b.count - a.count),
    },
    projects,
    repositories,
    progress,
    goals,
    feed,
    events,
    recommendations,
    daily: daily ? { ...daily, topics: parseJson<string[]>(daily.topics, []) } : null,
    achievements,
    heatmap,
  });
}
