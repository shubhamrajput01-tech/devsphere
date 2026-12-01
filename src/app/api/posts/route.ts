import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  body: z.string().trim().min(1).max(4000),
  type: z.enum(["post", "question", "achievement", "project", "article"]).default("post"),
  resourceUrl: z.string().url().max(500).optional().nullable(),
  problemId: z.string().optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const posts = await prisma.post.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        author: { select: { id: true, name: true, avatarUrl: true, role: true } },
        problem: { select: { id: true, title: true, slug: true, difficulty: true } },
        comments: { orderBy: { createdAt: "asc" }, take: 5, include: { author: { select: { id: true, name: true, avatarUrl: true } } } },
        _count: { select: { comments: true, likes: true, saves: true } },
        likes: { where: { userId: user.id }, select: { id: true } },
        saves: { where: { userId: user.id }, select: { id: true } },
      },
    });
    return success(posts.map((post) => ({ ...post, liked: post.likes.length > 0, saved: post.saves.length > 0, likes: undefined, saves: undefined })));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = schema.parse(await request.json());
    const post = await prisma.post.create({
      data: {
        authorId: user.id,
        body: input.body,
        type: input.type,
        resourceUrl: input.resourceUrl ?? null,
        problemId: input.problemId || null,
      },
      include: { author: { select: { id: true, name: true, avatarUrl: true, role: true } } },
    });
    return success(post, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Write a post of at most 4000 characters." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
