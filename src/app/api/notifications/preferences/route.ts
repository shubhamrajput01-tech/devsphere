import { errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/utils";

const DEFAULTS = {
  follows: true,
  connections: true,
  interactions: true,
  repositories: true,
  jobs: true,
  learning: true,
};

export async function GET() {
  try {
    const user = await requireUser();
    const preference = await prisma.notificationPreference.findUnique({ where: { userId: user.id } });
    return success({ preferences: { ...DEFAULTS, ...parseJson<Record<string, boolean>>(preference?.flags, {}) } });
  } catch (error) {
    return errorResponse(error);
  }
}
