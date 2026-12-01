import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, clientIp, errorResponse, rateLimit, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { runCode } from "@/lib/executor";
import { notify } from "@/lib/notify";
import { submissionSchema } from "@/lib/validations";

export async function GET(request: Request) {
  const user = await requireUser();
  const problemId = new URL(request.url).searchParams.get("problemId");
  const submissions = await prisma.submission.findMany({
    where: { userId: user.id, ...(problemId ? { problemId } : {}) },
    orderBy: { createdAt: "desc" },
    take: problemId ? 50 : 30,
    include: { problem: { select: { title: true, slug: true } } },
  });
  return success(submissions);
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    rateLimit(`submit:${user.id}`, 25, 60 * 1000);
    const input = submissionSchema.parse(await request.json());

    const problem = await prisma.codingProblem.findUnique({
      where: { id: input.problemId },
      include: { testCases: { orderBy: { order: "asc" } } },
    });
    if (!problem) throw new ApiError("Problem not found.", 404);
    if (problem.testCases.length === 0) throw new ApiError("This problem has no test cases yet.", 400);

    let passed = 0;
    let verdict = "ACCEPTED";
    let runtimeMs = 0;
    let memoryKb: number | null = null;
    let stderr = "";
    const failures: { index: number; input?: string; expected?: string; actual?: string; hidden: boolean; verdict: string }[] = [];

    for (let index = 0; index < problem.testCases.length; index++) {
      const testCase = problem.testCases[index];
      const run = await runCode(input.code, input.language, testCase.input, input.timeout);
      runtimeMs += run.timeMs ?? 0;
      if (run.memoryKb) memoryKb = Math.max(memoryKb ?? 0, run.memoryKb);

      if (run.verdict !== "OK") {
        verdict = run.verdict;
        stderr = run.stderr || run.error || "";
        failures.push({
          index: index + 1,
          ...(testCase.isHidden ? {} : { input: testCase.input, expected: testCase.expectedOutput, actual: run.stdout }),
          hidden: testCase.isHidden,
          verdict: run.verdict,
        });
        break;
      }

      const actual = run.stdout.trim();
      const expected = testCase.expectedOutput.trim();
      if (actual === expected) {
        passed++;
      } else {
        verdict = "WRONG_ANSWER";
        failures.push({
          index: index + 1,
          ...(testCase.isHidden ? {} : { input: testCase.input, expected: testCase.expectedOutput, actual }),
          hidden: testCase.isHidden,
          verdict: "WRONG_ANSWER",
        });
        break;
      }
    }

    const submission = await prisma.submission.create({
      data: {
        userId: user.id,
        problemId: problem.id,
        language: input.language,
        code: input.code,
        verdict,
        passed,
        total: problem.testCases.length,
        runtimeMs,
        memoryKb,
        stderr: stderr.slice(0, 4000) || null,
      },
    });

    if (verdict === "ACCEPTED") {
      const prior = await prisma.submission.count({
        where: { userId: user.id, problemId: problem.id, verdict: "ACCEPTED", id: { not: submission.id } },
      });
      if (prior === 0) {
        await prisma.achievement.create({
          data: { userId: user.id, label: `Solved “${problem.title}”`, source: "PROBLEM" },
        });
        await notify(user.id, "LEARNING", "Problem solved", `You solved ${problem.title}.`, `/practice/${problem.slug}`);
      }
      const solvedCount = await prisma.submission.findMany({
        where: { userId: user.id, verdict: "ACCEPTED" },
        select: { problemId: true },
        distinct: ["problemId"],
      });
      if ([5, 10, 25, 50].includes(solvedCount.length)) {
        await prisma.achievement.create({
          data: { userId: user.id, label: `${solvedCount.length} problems solved`, source: "MILESTONE" },
        });
      }
    }

    return success({
      id: submission.id,
      verdict,
      passed,
      total: problem.testCases.length,
      runtimeMs,
      memoryKb,
      stderr: stderr.slice(0, 2000),
      failures: failures.slice(0, 5),
      createdAt: submission.createdAt,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check your code selection and try again." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
