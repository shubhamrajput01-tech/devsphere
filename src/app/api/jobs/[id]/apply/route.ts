import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { z } from "zod";

const schema = z.object({
  coverLetter: z.string().trim().max(4000).optional(),
  externalUrl: z.string().url().max(500).optional().nullable(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    if (user.role !== "DEVELOPER") throw new ApiError("Only developers can apply to jobs.", 403);
    const { id } = await context.params;
    const job = await prisma.job.findUnique({ where: { id }, select: { id: true, title: true, recruiterId: true, status: true, externalUrl: true } });
    if (!job) throw new ApiError("Job not found.", 404);
    if (job.status !== "OPEN") throw new ApiError("This job is closed.", 400);
    const input = schema.parse(await request.json());
    const application = await prisma.application.upsert({
      where: { jobId_applicantId: { jobId: id, applicantId: user.id } },
      create: { jobId: id, applicantId: user.id, coverLetter: input.coverLetter ?? null, externalUrl: input.externalUrl ?? null },
      update: { coverLetter: input.coverLetter ?? null, externalUrl: input.externalUrl ?? null, status: "APPLIED" },
    });
    await notify(job.recruiterId, "JOB", "New application", `${user.name} applied to ${job.title}.`, `/jobs/${job.id}`);
    return success({ application, externalUrl: job.externalUrl ?? input.externalUrl ?? null }, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid application." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    await prisma.application.deleteMany({ where: { jobId: id, applicantId: user.id } });
    return success({ withdrawn: true });
  } catch (error) {
    return errorResponse(error);
  }
}
