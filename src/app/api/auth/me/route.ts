import { getSession, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getSession();
  if (!session) return success({ user: null });
  const profile = await prisma.profile.findUnique({ where: { userId: session.id } });
  const counts = await prisma.$transaction([
    prisma.submission.count({ where: { userId: session.id } }),
    prisma.repository.count({ where: { ownerId: session.id } }),
    prisma.post.count({ where: { authorId: session.id } }),
  ]);
  return success({
    user: { ...session, profile },
    stats: { submissions: counts[0], repositories: counts[1], posts: counts[2] },
  });
}
