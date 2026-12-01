import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createSnapshot, makeSha } from "@/lib/git";
import { ownRepository } from "@/lib/repo-access";
import { branchSchema } from "@/lib/validations";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const repository = await ownRepository(id, user.id);
    const input = branchSchema.parse(await request.json());

    if (input.action === "SWITCH") {
      const branch = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: input.name } } });
      if (!branch) throw new ApiError("Branch not found.", 404);
      const updated = await prisma.repository.update({ where: { id }, data: { currentBranch: input.name } });
      return success({ currentBranch: updated.currentBranch });
    }

    if (input.action === "CREATE") {
      const exists = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: input.name } } });
      if (exists) throw new ApiError("A branch with that name already exists.", 409);
      const source = input.from || repository.currentBranch;
      const sourceBranch = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: source } } });
      const [branch] = await prisma.$transaction([
        prisma.branch.create({ data: { repositoryId: id, name: input.name, headSha: sourceBranch?.headSha || "" } }),
        ...((await prisma.repoFile.findMany({ where: { repositoryId: id, branch: source } })).map((file) =>
          prisma.repoFile.create({ data: { repositoryId: id, branch: input.name, path: file.path, content: file.content, blobHash: file.blobHash } }),
        )),
      ]);
      return success(branch, 201);
    }

    if (input.action === "DELETE") {
      if (input.name === repository.defaultBranch) throw new ApiError("The default branch cannot be deleted.", 400);
      await prisma.$transaction([
        prisma.repoFile.deleteMany({ where: { repositoryId: id, branch: input.name } }),
        prisma.branch.delete({ where: { repositoryId_name: { repositoryId: id, name: input.name } } }),
      ]);
      const current = repository.currentBranch === input.name ? repository.defaultBranch : repository.currentBranch;
      await prisma.repository.update({ where: { id }, data: { currentBranch: current } });
      return success({ deleted: true });
    }

    const source = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: input.name } } });
    const target = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: input.from || repository.defaultBranch } } });
    if (!source || !target) throw new ApiError("Source or target branch not found.", 404);
    if (source.name === target.name) throw new ApiError("Select two different branches.", 400);

    let ancestorFound = false;
    let cursor: string | null = target.headSha;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      if (cursor === source.headSha) { ancestorFound = true; break; }
      visited.add(cursor);
      const historyCommit: { parentSha: string | null } | null = await prisma.commit.findFirst({ where: { repositoryId: id, sha: cursor } });
      cursor = historyCommit?.parentSha ?? null;
    }
    if (!ancestorFound) {
      throw new ApiError("Only fast-forward merges are supported. The target branch has diverged — review it through a pull request instead.", 409);
    }

    const sourceFiles = await prisma.repoFile.findMany({ where: { repositoryId: id, branch: source.name } });
    await prisma.repoFile.deleteMany({ where: { repositoryId: id, branch: target.name } });
    for (const file of sourceFiles) {
      await prisma.repoFile.create({ data: { repositoryId: id, branch: target.name, path: file.path, content: file.content, blobHash: file.blobHash } });
    }
    const sha = makeSha(`merge:${id}:${source.name}:${target.name}`);
    await prisma.commit.create({
      data: {
        repositoryId: id,
        sha,
        message: `Merge branch '${source.name}' into '${target.name}'`,
        authorId: user.id,
        parentSha: source.headSha || null,
        branch: target.name,
        snapshot: createSnapshot(sourceFiles.map((file) => ({ path: file.path, content: file.content }))),
      },
    });
    await prisma.branch.update({ where: { id: target.id }, data: { headSha: sha } });
    return success({ merged: true, branch: target.name });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the branch name." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
