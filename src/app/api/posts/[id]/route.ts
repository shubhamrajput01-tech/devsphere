import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({ body: z.string().trim().min(1).max(4000) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const post = await prisma.post.findUnique({ where: { id } });
    if (!post) throw new ApiError("Post not found.", 404);
    if (post.authorId !== user.id) throw new ApiError("You cannot edit this post.", 403);
    const input = schema.parse(await request.json());
    return success(await prisma.post.update({ where: { id }, data: { body: input.body } }));
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Write a post of at most 4000 characters." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const post = await prisma.post.findUnique({ where: { id } });
    if (!post) throw new ApiError("Post not found.", 404);
    if (post.authorId !== user.id) throw new ApiError("You cannot delete this post.", 403);
    await prisma.post.delete({ where: { id } });
    return success({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
