import { errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireUser();
    const [mine, received] = await Promise.all([
      prisma.application.findMany({
        where: { applicantId: user.id },
        orderBy: { createdAt: "desc" },
        include: { job: { select: { id: true, title: true, type: true, location: true, company: { select: { name: true } } } } },
      }),
      user.role === "RECRUITER" ? prisma.application.findMany({
        where: { job: { recruiterId: user.id } },
        orderBy: { createdAt: "desc" },
        include: {
          applicant: { select: { id: true, name: true, avatarUrl: true, profile: { select: { headline: true, skills: true } } } },
          job: { select: { id: true, title: true } },
        },
      }) : Promise.resolve([]),
    ]);
    return success({ mine, received });
  } catch (error) {
    return errorResponse(error);
  }
}
