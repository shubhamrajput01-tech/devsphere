import { requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(request: Request) {
  const user = await requireUser();
  const q = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (q.length < 2) return success([]);
  const contains = { contains: q };

  const [problems, repositories, developers, jobs] = await Promise.all([
    prisma.codingProblem.findMany({
      where: { OR: [{ title: contains }, { topics: contains }] },
      select: { slug: true, title: true },
      take: 6,
    }),
    prisma.repository.findMany({
      where: {
        AND: [
          { OR: [{ ownerId: user.id }, { visibility: "PUBLIC" }] },
          { OR: [{ name: contains }, { description: contains }] },
        ],
      },
      select: { id: true, name: true, ownerId: true },
      take: 6,
    }),
    prisma.user.findMany({
      where: {
        AND: [
          { id: { not: user.id } },
          { OR: [{ name: contains }, { email: contains }, { profile: { isPublic: true, headline: contains } }] },
        ],
      },
      select: { id: true, name: true },
      take: 6,
    }),
    prisma.job.findMany({
      where: { status: "OPEN", OR: [{ title: contains }, { description: contains }, { skills: contains }] },
      select: { id: true, title: true },
      take: 6,
    }),
  ]);

  return success([
    ...problems.map((item) => ({ label: item.title, href: `/practice/${item.slug}`, group: "Problem" })),
    ...repositories.map((item) => ({ label: item.name, href: `/repositories/${item.id}`, group: "Repository" })),
    ...developers.map((item) => ({ label: item.name, href: `/community/${item.id}`, group: "Developer" })),
    ...jobs.map((item) => ({ label: item.title, href: `/jobs/${item.id}`, group: "Opportunity" })),
  ]);
}
