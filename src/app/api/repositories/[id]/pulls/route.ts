import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { diffSnapshots, statsFromDiff } from "@/lib/git";
import { getRepository } from "@/lib/repo-access";
import { pullSchema } from "@/lib/validations";

type Context = { params: Promise<{ id: string }> };

async function snapshotOfBranch(repositoryId: string, name: string) {
  const branch = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId, name } } });
  if (!branch) return null;
  const commit = await prisma.commit.findFirst({ where: { repositoryId, sha: branch.headSha } });
  if (commit) return commit.snapshot;
  const files = await prisma.repoFile.findMany({ where: { repositoryId, branch: name } });
  return JSON.stringify(files.map((file) => ({ path: file.path, content: file.content })));
}

export async function GET(_request: Request, context: Context) {
  const user = await requireUser();
  const { id } = await context.params;
  await getRepository(id, user.id);
  const pulls = await prisma.pullRequest.findMany({
    where: { repositoryId: id },
    orderBy: { number: "desc" },
    include: {
      author: { select: { name: true } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
    },
  });
  return success(pulls);
}

export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await getRepository(id, user.id);
    const input = pullSchema.parse(await request.json());
    const [source, target] = await Promise.all([
      snapshotOfBranch(id, input.sourceBranch),
      snapshotOfBranch(id, input.targetBranch),
    ]);
    if (source === null || target === null) throw new ApiError("One of the branches does not exist.", 404);
    if (source === target) throw new ApiError("There are no changes between these branches.", 400);
    const diffs = diffSnapshots(target, source);
    const last = await prisma.pullRequest.findFirst({ where: { repositoryId: id }, orderBy: { number: "desc" }, select: { number: true } });
    const pull = await prisma.pullRequest.create({
      data: {
        repositoryId: id,
        authorId: user.id,
        number: (last?.number ?? 0) + 1,
        title: input.title,
        body: input.body,
        sourceBranch: input.sourceBranch,
        targetBranch: input.targetBranch,
        status: "OPEN",
      },
    });
    return success({ pull, diffs, stats: statsFromDiff(diffs) }, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the pull request fields." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
