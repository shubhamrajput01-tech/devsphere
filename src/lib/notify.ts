import { prisma } from "./db";
import { parseJson } from "./utils";

const DEFAULTS = {
  follows: true,
  connections: true,
  interactions: true,
  repositories: true,
  jobs: true,
  learning: true,
};

export async function notify(
  userId: string,
  type: string,
  title: string,
  body?: string,
  link?: string,
) {
  const preference = await prisma.notificationPreference.findUnique({ where: { userId } });
  const flags = parseJson<Record<string, boolean>>(preference?.flags, DEFAULTS);
  const group: Record<string, string> = {
    FOLLOW: "follows",
    CONNECTION: "connections",
    LIKE: "interactions",
    COMMENT: "interactions",
    REPOSITORY: "repositories",
    PULL_REQUEST: "repositories",
    JOB: "jobs",
    LEARNING: "learning",
    CHALLENGE: "learning",
    SYSTEM: "follows",
  };
  const channel = group[type] ?? "follows";
  if (flags[channel] === false) return null;
  return prisma.notification.create({
    data: { userId, type, title, body, link },
  });
}
