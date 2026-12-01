import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ownRepository } from "@/lib/repo-access";
import { stringify } from "@/lib/utils";
import { z } from "zod";

const schema = z.object({
  title: z.string().min(1).max(200).optional(),
  body: z.string().max(10000).optional(),
  status: z.enum(["OPEN", "CLOSED"]).optional(),
  labels: z.array(z.string()).optional(),
  assigneeId: z.string().nullable().optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string; issueId: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id, issueId } = await context.params;
    await ownRepository(id, user.id);
    const input = schema.parse(await request.json());
    const issue = await prisma.issue.update({
      where: { id: issueId, repositoryId: id },
      data: {
        title: input.title,
        body: input.body,
        status: input.status,
        labels: input.labels ? stringify(input.labels) : undefined,
        assigneeId: input.assigneeId === undefined ? undefined : input.assigneeId,
      },
    });
    return success(issue);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid issue update." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
