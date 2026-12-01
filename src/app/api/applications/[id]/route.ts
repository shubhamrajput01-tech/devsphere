import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { z } from "zod";

const schema = z.object({ status: z.enum(["APPLIED", "REVIEWED", "SHORTLISTED", "REJECTED", "HIRED"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const application = await prisma.application.findUnique({
      where: { id },
      include: { job: { select: { recruiterId: true, title: true } } },
    });
    if (!application) throw new ApiError("Application not found.", 404);
    if (application.job.recruiterId !== user.id) throw new ApiError("Only the recruiter can update this application.", 403);
    const input = schema.parse(await request.json());
    const updated = await prisma.application.update({ where: { id }, data: { status: input.status } });
    await notify(application.applicantId, "JOB", "Application update", `${application.job.title}: ${input.status.toLowerCase()}.`, "/jobs");
    return success(updated);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid status." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
