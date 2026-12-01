import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createSnapshot, makeSha, readSnapshot } from "@/lib/git";
import { ownRepository } from "@/lib/repo-access";
import { commitSchema } from "@/lib/validations";
import { z } from "zod";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const user = await requireUser();
  const { id } = await context.params;
  await ownRepository(id, user.id);
  const commits = await prisma.commit.findMany({
    where: { repositoryId: id },
    orderBy: { createdAt: "desc" },
    include: { author: { select: { id: true, name: true } } },
  });
  return success(commits);
}

const revertSchema = z.object({ action: z.literal("REVERT"), sha: z.string().min(1) });

export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const repository = await ownRepository(id, user.id);
    const body = await request.json();

    if (body && body.action === "REVERT") {
      const input = revertSchema.parse(body);
      const target = await prisma.commit.findFirst({ where: { repositoryId: id, sha: input.sha } });
      if (!target) throw new Error("Commit not found.");
      const parent = target.parentSha
        ? await prisma.commit.findFirst({ where: { repositoryId: id, sha: target.parentSha } })
        : null;
      const restored = parent ? readSnapshot(parent.snapshot) : [];
      const branch = target.branch;
      await prisma.repoFile.deleteMany({ where: { repositoryId: id, branch } });
      for (const file of restored) {
        await prisma.repoFile.create({ data: { repositoryId: id, branch, path: file.path, content: file.content } });
      }
      const sha = makeSha(`revert:${target.sha}:${user.id}`);
      const commit = await prisma.commit.create({
        data: {
          repositoryId: id,
          sha,
          message: `Revert "${target.message}"`,
          authorId: user.id,
          parentSha: target.sha,
          branch,
          snapshot: createSnapshot(restored),
        },
      });
      await prisma.branch.updateMany({ where: { repositoryId: id, name: branch }, data: { headSha: sha } });
      return success(commit, 201);
    }

    const input = commitSchema.parse(body);
    const branch = repository.branches.find((item) => item.name === input.branch);
    if (!branch) throw new Error("Branch not found.");
    const files = await prisma.repoFile.findMany({ where: { repositoryId: id, branch: input.branch } });
    const snapshot = createSnapshot(files.map((file) => ({ path: file.path, content: file.content })));
    const head = await prisma.commit.findFirst({ where: { repositoryId: id, sha: branch.headSha } });
    if (head && head.snapshot === snapshot) throw new Error("Nothing to commit — the working tree is clean.");

    const sha = makeSha(`commit:${id}:${input.branch}:${input.message}:${user.id}`);
    const commit = await prisma.commit.create({
      data: {
        repositoryId: id,
        sha,
        message: input.message,
        authorId: user.id,
        parentSha: branch.headSha || null,
        branch: input.branch,
        snapshot,
      },
    });
    await prisma.branch.update({ where: { id: branch.id }, data: { headSha: sha } });
    await prisma.repository.update({ where: { id }, data: { updatedAt: new Date() } });
    return success(commit, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Enter a commit message." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
