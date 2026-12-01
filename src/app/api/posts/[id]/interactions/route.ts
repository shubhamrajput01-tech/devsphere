import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { z } from "zod";

const schema = z.object({
  action: z.enum(["LIKE", "UNLIKE", "SAVE", "UNSAVE", "COMMENT"]),
  body: z.string().trim().min(1).max(2000).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const post = await prisma.post.findUnique({ where: { id }, select: { id: true, authorId: true } });
    if (!post) throw new ApiError("Post not found.", 404);
    const input = schema.parse(await request.json());

    if (input.action === "LIKE") {
      await prisma.like.upsert({ where: { postId_userId: { postId: id, userId: user.id } }, create: { postId: id, userId: user.id }, update: {} });
      if (post.authorId !== user.id) await notify(post.authorId, "LIKE", "Someone liked your post", undefined, "/community");
      return success({ liked: true });
    }
    if (input.action === "UNLIKE") {
      await prisma.like.deleteMany({ where: { postId: id, userId: user.id } });
      return success({ liked: false });
    }
    if (input.action === "SAVE") {
      await prisma.save.upsert({ where: { postId_userId: { postId: id, userId: user.id } }, create: { postId: id, userId: user.id }, update: {} });
      return success({ saved: true });
    }
    if (input.action === "UNSAVE") {
      await prisma.save.deleteMany({ where: { postId: id, userId: user.id } });
      return success({ saved: false });
    }
    if (!input.body) throw new ApiError("Write a comment first.", 400);
    const comment = await prisma.comment.create({ data: { postId: id, authorId: user.id, body: input.body }, include: { author: { select: { id: true, name: true, avatarUrl: true } } } });
    if (post.authorId !== user.id) await notify(post.authorId, "COMMENT", "New comment on your post", input.body.slice(0, 120), "/community");
    return success(comment, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid interaction." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
