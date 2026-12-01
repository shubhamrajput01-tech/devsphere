import { NextResponse } from "next/server";
import { ApiError, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/utils";

type Example = { input: string; output: string; explanation?: string };

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const user = await requireUser();
    const { slug } = await context.params;
    const problem = await prisma.codingProblem.findUnique({
      where: { slug },
      include: {
        testCases: { where: { isHidden: false }, orderBy: { order: "asc" } },
      },
    });
    if (!problem) throw new ApiError("Problem not found.", 404);

    const parsedExamples = parseJson<Example[]>(problem.examples, []);
    const examples = Array.isArray(parsedExamples)
      ? parsedExamples
      : [{ input: "", output: String(parsedExamples ?? "") }];

    const submissions = await prisma.submission.findMany({
      where: { userId: user.id, problemId: problem.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, verdict: true, language: true, passed: true, total: true, createdAt: true },
    });

    const discussions = await prisma.post.findMany({
      where: { problemId: problem.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        author: { select: { id: true, name: true, avatarUrl: true } },
        _count: { select: { comments: true, likes: true } },
      },
    });

    return success({
      problem: {
        id: problem.id,
        slug: problem.slug,
        title: problem.title,
        difficulty: problem.difficulty,
        statement: problem.statement,
        inputFormat: problem.inputFormat,
        outputFormat: problem.outputFormat,
        constraints: problem.constraints,
        examples,
        hints: parseJson<string[]>(problem.hints, []),
        editorial: problem.editorial,
        topics: parseJson<string[]>(problem.topics, []),
        points: problem.points,
        testCases: problem.testCases.map((testCase) => ({ input: testCase.input, expectedOutput: testCase.expectedOutput })),
        createdById: problem.createdById,
      },
      submissions,
      discussions,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
