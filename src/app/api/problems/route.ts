import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { customProblemSchema } from "@/lib/validations";
import { slugify, stringify } from "@/lib/utils";

export async function GET(request: Request) {
  const user = await requireUser();
  const params = new URL(request.url).searchParams;
  const difficulty = params.get("difficulty");
  const topic = params.get("topic");
  const q = params.get("q")?.trim();
  const status = params.get("status");

  const solvedRows = await prisma.submission.findMany({
    where: { userId: user.id, verdict: "ACCEPTED" },
    select: { problemId: true },
  });
  const solvedIds = new Set(solvedRows.map((row) => row.problemId));

  const problems = await prisma.codingProblem.findMany({
    where: {
      AND: [
        difficulty ? { difficulty } : {},
        topic ? { topics: { contains: topic } } : {},
        q ? { OR: [{ title: { contains: q } }, { topics: { contains: q } }] } : {},
        status === "solved" ? { id: { in: [...solvedIds] } } : status === "unsolved" ? { id: { notIn: [...solvedIds] } } : {},
      ],
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, slug: true, title: true, difficulty: true, topics: true, points: true, isDaily: true,
      _count: { select: { submissions: true } },
    },
  });

  const allTopics = await prisma.codingProblem.findMany({ select: { topics: true } });
  const topics = [...new Set(allTopics.flatMap((item) => {
    try { return JSON.parse(item.topics) as string[]; } catch { return []; }
  }))].sort();

  return success({
    problems: problems.map((problem) => ({
      ...problem,
      topics: JSON.parse(problem.topics) as string[],
      solved: solvedIds.has(problem.id),
      submissions: problem._count.submissions,
    })),
    topics,
    solvedCount: solvedIds.size,
  });
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = customProblemSchema.parse(await request.json());
    const baseSlug = slugify(input.title) || "custom-problem";
    const existing = await prisma.codingProblem.count({ where: { slug: { startsWith: baseSlug } } });
    const problem = await prisma.codingProblem.create({
      data: {
        slug: existing ? `${baseSlug}-${existing + 1}` : baseSlug,
        title: input.title,
        difficulty: input.difficulty,
        statement: input.statement,
        inputFormat: input.inputFormat,
        outputFormat: input.outputFormat,
        constraints: input.constraints,
        examples: input.examples || "[]",
        hints: "[]",
        editorial: "Community-authored problem — no editorial yet.",
        topics: stringify(input.topics),
        points: input.difficulty === "HARD" ? 30 : input.difficulty === "MEDIUM" ? 20 : 10,
        createdById: user.id,
        testCases: {
          create: input.testCases.map((testCase, order) => ({
            input: testCase.input,
            expectedOutput: testCase.output,
            isHidden: testCase.hidden,
            order,
          })),
        },
      },
    });
    return success({ slug: problem.slug }, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the problem fields and test cases." } }, { status: 400 });
    }
    return errorResponse(error instanceof ApiError ? error : error);
  }
}
