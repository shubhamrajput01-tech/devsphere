import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createSnapshot, makeSha } from "@/lib/git";
import { ownRepository } from "@/lib/repo-access";
import { z } from "zod";

const schema = z.object({
  status: z.enum(["OPEN", "APPROVED", "CHANGES_REQUESTED", "CLOSED"]).optional(),
  action: z.enum(["MERGE"]).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string; prId: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id, prId } = await context.params;
    await ownRepository(id, user.id);
    const pull = await prisma.pullRequest.findFirst({ where: { id: prId, repositoryId: id } });
    if (!pull) throw new ApiError("Pull request not found.", 404);
    const input = schema.parse(await request.json());

    if (input.action === "MERGE") {
      if (pull.status === "MERGED") throw new ApiError("This pull request is already merged.", 400);
      const source = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: pull.sourceBranch } } });
      const target = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: pull.targetBranch } } });
      if (!source || !target) throw new ApiError("Branch not found.", 404);

      let isAncestor = false;
      let cursor: string | null = target.headSha;
      const visited = new Set<string>();
      while (cursor && !visited.has(cursor)) {
        if (cursor === source.headSha) { isAncestor = true; break; }
        visited.add(cursor);
        const historyCommit: { parentSha: string | null } | null = await prisma.commit.findFirst({ where: { repositoryId: id, sha: cursor } });
        cursor = historyCommit?.parentSha ?? null;
      }
      if (!isAncestor) throw new ApiError("This pull request cannot be merged automatically because the branches have diverged.", 409);

      const sourceFiles = await prisma.repoFile.findMany({ where: { repositoryId: id, branch: source.name } });
      await prisma.repoFile.deleteMany({ where: { repositoryId: id, branch: target.name } });
      for (const file of sourceFiles) {
        await prisma.repoFile.create({ data: { repositoryId: id, branch: target.name, path: file.path, content: file.content, blobHash: file.blobHash } });
      }
      const sha = makeSha(`pr-merge:${pull.id}:${user.id}`);
      await prisma.commit.create({
        data: {
          repositoryId: id,
          sha,
          message: `Merge pull request #${pull.number} from ${pull.sourceBranch}`,
          authorId: user.id,
          parentSha: source.headSha || null,
          branch: target.name,
          snapshot: createSnapshot(sourceFiles.map((file) => ({ path: file.path, content: file.content }))),
        },
      });
      await prisma.branch.update({ where: { id: target.id }, data: { headSha: sha } });
      const updated = await prisma.pullRequest.update({ where: { id: prId }, data: { status: "MERGED" } });
      return success(updated);
    }

    const updated = await prisma.pullRequest.update({
      where: { id: prId },
      data: { status: input.status },
    });
    return success(updated);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid pull request update." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
