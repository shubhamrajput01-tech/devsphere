import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRepository } from "@/lib/repo-access";
import { issueSchema } from "@/lib/validations";
import { stringify } from "@/lib/utils";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const user = await requireUser();
  const { id } = await context.params;
  await getRepository(id, user.id);
  const issues = await prisma.issue.findMany({
    where: { repositoryId: id },
    orderBy: { number: "desc" },
    include: {
      author: { select: { name: true } },
      assignee: { select: { name: true } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
    },
  });
  return success(issues);
}

export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await getRepository(id, user.id);
    const input = issueSchema.parse(await request.json());
    const last = await prisma.issue.findFirst({ where: { repositoryId: id }, orderBy: { number: "desc" }, select: { number: true } });
    const issue = await prisma.issue.create({
      data: {
        repositoryId: id,
        authorId: user.id,
        number: (last?.number ?? 0) + 1,
        title: input.title,
        body: input.body,
        labels: stringify(input.labels),
        assigneeId: input.assigneeId || null,
      },
    });
    return success(issue, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the issue fields." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
