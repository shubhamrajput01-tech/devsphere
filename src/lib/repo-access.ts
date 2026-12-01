import { ApiError } from "./auth";
import { prisma } from "./db";

export async function getRepository(id: string, userId: string) {
  const repository = await prisma.repository.findUnique({
    where: { id },
    include: { branches: true },
  });
  if (!repository) throw new ApiError("Repository not found.", 404);
  if (repository.visibility === "PRIVATE" && repository.ownerId !== userId) {
    throw new ApiError("You do not have access to this repository.", 403);
  }
  return repository;
}

export async function ownRepository(id: string, userId: string) {
  const repository = await getRepository(id, userId);
  if (repository.ownerId !== userId) throw new ApiError("Only the owner can modify this repository.", 403);
  return repository;
}

export function assertSafePath(path: string) {
  if (!path || path.includes("..") || path.startsWith("/") || path.includes("\\")) {
    throw new ApiError("Invalid file path.", 400);
  }
}
