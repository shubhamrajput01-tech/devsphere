import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({ status: z.enum(["OPEN", "CLOSED"]) });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const job = await prisma.job.findUnique({
      where: { id },
      include: {
        company: { select: { id: true, name: true, website: true, verified: true } },
        recruiter: { select: { name: true, avatarUrl: true } },
        applications: { where: { applicantId: user.id }, select: { id: true, status: true, coverLetter: true, externalUrl: true } },
        _count: { select: { applications: true } },
      },
    });
    if (!job) throw new ApiError("Job not found.", 404);
    return success({ ...job, applied: job.applications.length > 0 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const job = await prisma.job.findUnique({ where: { id } });
    if (!job) throw new ApiError("Job not found.", 404);
    if (job.recruiterId !== user.id) throw new ApiError("Only the poster can update this job.", 403);
    const input = schema.parse(await request.json());
    return success(await prisma.job.update({ where: { id }, data: { status: input.status } }));
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid status." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
