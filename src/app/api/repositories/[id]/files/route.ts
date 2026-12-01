import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { blobHash } from "@/lib/git";
import { prisma } from "@/lib/db";
import { assertSafePath, ownRepository } from "@/lib/repo-access";
import { repoFileSchema } from "@/lib/validations";

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const repository = await ownRepository(id, user.id);
    const input = repoFileSchema.parse(await request.json());
    assertSafePath(input.path);
    const branch = repository.currentBranch;
    const file = await prisma.repoFile.upsert({
      where: { repositoryId_branch_path: { repositoryId: id, branch, path: input.path } },
      create: { repositoryId: id, branch, path: input.path, content: input.content, blobHash: blobHash(input.content) },
      update: { content: input.content, blobHash: blobHash(input.content) },
    });
    await prisma.repository.update({ where: { id }, data: { updatedAt: new Date() } });
    return success(file);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the file path and content." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const repository = await ownRepository(id, user.id);
    const path = new URL(request.url).searchParams.get("path") || "";
    assertSafePath(path);
    await prisma.repoFile.deleteMany({ where: { repositoryId: id, branch: repository.currentBranch, path } });
    return success({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
