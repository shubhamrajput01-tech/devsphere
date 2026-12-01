import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRepository, ownRepository } from "@/lib/repo-access";
import { blobHash, diffSnapshots } from "@/lib/git";
import { z } from "zod";

const patchSchema = z.object({
  name: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/).optional(),
  description: z.string().max(300).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  githubUrl: z.string().url().optional().or(z.literal("")),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await context.params;
  const repository = await getRepository(id, user.id);
  const branch = new URL(request.url).searchParams.get("branch") || repository.currentBranch;
  const [files, commits, branches, issues, pulls] = await Promise.all([
    prisma.repoFile.findMany({ where: { repositoryId: id, branch }, orderBy: { path: "asc" } }),
    prisma.commit.findMany({ where: { repositoryId: id, branch }, orderBy: { createdAt: "desc" }, take: 30, include: { author: { select: { name: true } } } }),
    prisma.branch.findMany({ where: { repositoryId: id } }),
    prisma.issue.findMany({ where: { repositoryId: id }, orderBy: { number: "desc" }, take: 30, include: { author: { select: { name: true } }, assignee: { select: { name: true } } } }),
    prisma.pullRequest.findMany({ where: { repositoryId: id }, orderBy: { number: "desc" }, take: 30, include: { author: { select: { name: true } } } }),
  ]);
  const head = branches.find((item) => item.name === branch);
  const headCommit = head ? await prisma.commit.findFirst({ where: { repositoryId: id, sha: head.headSha } }) : null;
  const workingSnapshot = JSON.stringify(files.map((file) => ({ path: file.path, content: file.content, hash: blobHash(file.content) })));
  const changes = headCommit ? diffSnapshots(headCommit.snapshot, workingSnapshot) : [];

  return success({
    repository: {
      id: repository.id, name: repository.name, description: repository.description,
      visibility: repository.visibility, defaultBranch: repository.defaultBranch,
      currentBranch: repository.currentBranch, githubUrl: repository.githubUrl,
      owner: { id: repository.ownerId },
    },
    branch, files, commits, branches, issues, pulls,
    workingChanges: changes.map((change) => ({ path: change.path, status: change.status })),
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await ownRepository(id, user.id);
    const input = patchSchema.parse(await request.json());
    const updated = await prisma.repository.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        githubUrl: input.githubUrl === "" ? null : input.githubUrl,
      },
    });
    return success(updated);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the repository settings." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    await ownRepository(id, user.id);
    await prisma.repository.delete({ where: { id } });
    return success({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
