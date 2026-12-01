import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { blobHash, createSnapshot, makeSha } from "@/lib/git";
import { z } from "zod";

const schema = z.object({
  owner: z.string().trim().min(1).max(100),
  repo: z.string().trim().min(1).max(100),
  token: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = schema.parse(await request.json());
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${input.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    const infoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}`, { headers });
    if (!infoRes.ok) throw new ApiError("GitHub repository not found or token is invalid.", 400);
    const info = (await infoRes.json()) as { name: string; description: string | null; default_branch: string; private: boolean };

    const treeRes = await fetch(`https://api.github.com/repos/${input.owner}/${input.repo}/git/trees/${encodeURIComponent(info.default_branch)}?recursive=1`, { headers });
    if (!treeRes.ok) throw new ApiError("Could not read the GitHub repository tree.", 400);
    const tree = (await treeRes.json()) as { tree: { path: string; type: string; sha: string; size?: number }[] };

    const blobs = tree.tree
      .filter((item) => item.type === "blob" && (item.size ?? 0) < 200000)
      .slice(0, 40);
    const files: { path: string; content: string }[] = [];
    for (const blob of blobs) {
      const response = await fetch(`https://api.github.com/repos/${input.owner}/${input.repo}/git/blobs/${blob.sha}`, { headers });
      if (!response.ok) continue;
      const data = (await response.json()) as { content?: string; encoding?: string };
      if (data.encoding !== "base64" || !data.content) continue;
      files.push({ path: blob.path, content: Buffer.from(data.content.replace(/\s/g, ""), "base64").toString("utf8") });
    }

    const name = `${info.name}-gh`;
    const sha = makeSha(`github:${input.owner}/${input.repo}:${user.id}`);
    const repository = await prisma.repository.create({
      data: {
        ownerId: user.id,
        name,
        description: info.description,
        visibility: info.private ? "PRIVATE" : "PUBLIC",
        githubUrl: `https://github.com/${input.owner}/${input.repo}`,
        defaultBranch: info.default_branch,
        currentBranch: info.default_branch,
        files: { create: files.map((file) => ({ path: file.path, content: file.content, branch: info.default_branch, blobHash: blobHash(file.content) })) },
        branches: { create: { name: info.default_branch, headSha: sha } },
        commits: { create: { sha, message: `Imported from GitHub: ${input.owner}/${input.repo}`, authorId: user.id, branch: info.default_branch, snapshot: createSnapshot(files) } },
      },
    });
    return success({ id: repository.id, filesImported: files.length }, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Provide the owner, repository name and access token." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
