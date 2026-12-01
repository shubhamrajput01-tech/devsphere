import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  companyId: z.string().optional().nullable(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(20).max(10000),
  skills: z.string().trim().max(500).optional(),
  location: z.string().trim().max(150).optional(),
  type: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "REMOTE"]).default("FULL_TIME"),
  experience: z.string().trim().max(100).optional(),
  salary: z.string().trim().max(100).optional(),
  externalUrl: z.string().url().max(500).optional().nullable(),
  status: z.enum(["OPEN", "CLOSED"]).default("OPEN"),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const q = params.get("q")?.trim();
    const type = params.get("type");
    const jobs = await prisma.job.findMany({
      where: {
        status: "OPEN",
        ...(q ? { OR: [
          { title: { contains: q } },
          { description: { contains: q } },
          { skills: { contains: q } },
          { company: { name: { contains: q } } },
        ] } : {}),
        ...(type && type !== "ALL" ? { type } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        company: { select: { id: true, name: true, website: true, verified: true } },
        recruiter: { select: { name: true, avatarUrl: true } },
        applications: { where: { applicantId: user.id }, select: { id: true, status: true } },
        _count: { select: { applications: true } },
      },
    });
    return success(jobs.map((job) => ({ ...job, applied: job.applications.length > 0, applications: undefined })));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    if (user.role !== "RECRUITER") throw new ApiError("Only recruiters can post jobs.", 403);
    const input = schema.parse(await request.json());
    if (input.companyId) {
      const company = await prisma.company.findFirst({ where: { id: input.companyId, ownerId: user.id } });
      if (!company) throw new ApiError("Company not found or not owned by you.", 404);
    }
    const job = await prisma.job.create({
      data: {
        recruiterId: user.id,
        companyId: input.companyId ?? null,
        title: input.title,
        description: input.description,
        skills: input.skills ?? null,
        location: input.location ?? null,
        type: input.type,
        experience: input.experience ?? null,
        salary: input.salary ?? null,
        externalUrl: input.externalUrl ?? null,
        status: input.status,
      },
    });
    return success(job, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Fill in the required job fields correctly." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
