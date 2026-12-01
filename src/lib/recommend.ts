import { prisma } from "./db";
import { parseJson } from "./utils";

export type RecommendedProblem = {
  id: string;
  slug: string;
  title: string;
  difficulty: string;
  topics: string[];
  points: number;
  reason: string;
};

export async function recommendProblems(userId: string, limit = 5) {
  const [user, submissions] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { skillLevel: true, preferredLanguage: true, interests: true } }),
    prisma.submission.findMany({
      where: { userId },
      select: { problemId: true, verdict: true, problem: { select: { topics: true, difficulty: true } } },
    }),
  ]);

  const solved = new Set(
    submissions.filter((item) => item.verdict === "ACCEPTED").map((item) => item.problemId),
  );
  const weakTopics = new Map<string, number>();
  for (const item of submissions) {
    if (item.verdict === "ACCEPTED") continue;
    for (const topic of parseJson<string[]>(item.problem.topics, [])) {
      weakTopics.set(topic, (weakTopics.get(topic) ?? 0) + 1);
    }
  }
  const interests = parseJson<string[]>(user?.interests, []);
  const targetDifficulty =
    submissions.filter((item) => item.verdict === "ACCEPTED").length >= 8
      ? "MEDIUM"
      : user?.skillLevel === "ADVANCED"
        ? "MEDIUM"
        : "EASY";

  const problems = await prisma.codingProblem.findMany({
    where: { id: { notIn: [...solved] } },
    select: { id: true, slug: true, title: true, difficulty: true, topics: true, points: true, isDaily: true },
    take: 200,
  });

  const scored = problems.map((problem) => {
    const topics = parseJson<string[]>(problem.topics, []);
    let score = 0;
    const reasons: string[] = [];
    for (const topic of topics) {
      score += (weakTopics.get(topic) ?? 0) * 4;
      if (interests.includes(topic)) {
        score += 3;
        reasons.push(`matches your interest in ${topic}`);
      }
    }
    if (problem.difficulty === targetDifficulty) {
      score += 5;
      reasons.push(`fits your ${user?.skillLevel?.toLowerCase() || "current"} level`);
    }
    if (problem.isDaily) {
      score += 2;
      reasons.push("daily challenge");
    }
    return {
      ...problem,
      topics,
      score,
      reason: reasons.slice(0, 2).join(" · ") || "next in the curated library",
    };
  });

  return scored
    .sort((a, b) => b.score - a.score || a.points - b.points)
    .slice(0, limit)
    .map(({ id, slug, title, difficulty, topics, points, reason }): RecommendedProblem => ({
      id, slug, title, difficulty, topics, points, reason,
    }));
}
