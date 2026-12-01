import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({ body: z.string().trim().min(1).max(4000) });

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { slug } = await context.params;
    const problem = await prisma.codingProblem.findUnique({ where: { slug }, select: { id: true } });
    if (!problem) throw new Error("Problem not found.");
    const input = schema.parse(await request.json());
    const post = await prisma.post.create({
      data: { authorId: user.id, body: input.body, type: "POST", problemId: problem.id },
      include: { author: { select: { id: true, name: true, avatarUrl: true } }, _count: { select: { comments: true, likes: true } } },
    });
    return success(post, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Write a comment first." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
