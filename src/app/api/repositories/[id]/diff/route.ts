import { requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { diffSnapshots, readSnapshot, statsFromDiff } from "@/lib/git";
import { getRepository } from "@/lib/repo-access";

function resolveSnapshot(snapshot: string, files: { path: string; content: string }[]) {
  const parsed = readSnapshot(snapshot);
  return parsed.length ? snapshot : JSON.stringify(files.map((file) => ({ path: file.path, content: file.content })));
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await context.params;
  const repository = await getRepository(id, user.id);
  const params = new URL(request.url).searchParams;
  const base = params.get("base") || repository.defaultBranch;
  const head = params.get("head") || repository.currentBranch;

  async function snapshotFor(ref: string) {
    const branch = await prisma.branch.findUnique({ where: { repositoryId_name: { repositoryId: id, name: ref } } });
    if (branch) {
      const commit = await prisma.commit.findFirst({ where: { repositoryId: id, sha: branch.headSha } });
      if (commit) return resolveSnapshot(commit.snapshot, []);
      const files = await prisma.repoFile.findMany({ where: { repositoryId: id, branch: ref } });
      return JSON.stringify(files.map((file) => ({ path: file.path, content: file.content })));
    }
    const commit = await prisma.commit.findFirst({ where: { repositoryId: id, sha: ref } });
    if (commit) return commit.snapshot;
    const files = await prisma.repoFile.findMany({ where: { repositoryId: id, branch: ref } });
    return JSON.stringify(files.map((file) => ({ path: file.path, content: file.content })));
  }

  const [baseSnapshot, headSnapshot] = await Promise.all([snapshotFor(base), snapshotFor(head)]);
  const diffs = diffSnapshots(baseSnapshot, headSnapshot);
  return success({ base, head, diffs, stats: statsFromDiff(diffs) });
}
