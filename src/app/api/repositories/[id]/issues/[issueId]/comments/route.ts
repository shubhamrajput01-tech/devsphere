import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRepository } from "@/lib/repo-access";
import { z } from "zod";

const schema = z.object({ body: z.string().trim().min(1).max(4000) });

export async function POST(request: Request, context: { params: Promise<{ id: string; issueId: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id, issueId } = await context.params;
    await getRepository(id, user.id);
    const issue = await prisma.issue.findFirst({ where: { id: issueId, repositoryId: id } });
    if (!issue) throw new Error("Issue not found.");
    const input = schema.parse(await request.json());
    const comment = await prisma.issueComment.create({ data: { issueId, authorId: user.id, body: input.body } });
    return success(comment, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Write a comment first." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
