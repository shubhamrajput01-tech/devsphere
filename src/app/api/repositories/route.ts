import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { repositorySchema } from "@/lib/validations";
import { blobHash, createSnapshot, makeSha } from "@/lib/git";
import { stringify } from "@/lib/utils";

const LICENSES: Record<string, string> = {
  MIT: "MIT License\n\nCopyright (c) {year} {name}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND.",
  APACHE: "Apache License 2.0\n\nLicensed under the Apache License, Version 2.0 (the \"License\"); you may not use this file except in compliance with the License. You may obtain a copy at https://www.apache.org/licenses/LICENSE-2.0\n\nUnless required by applicable law or agreed to in writing, software distributed under the License is distributed on an \"AS IS\" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.",
};

const GITIGNORE: Record<string, string> = {
  NODE: "node_modules/\n.next/\ndist/\n.env\n*.log\n",
  PYTHON: "__pycache__/\n*.pyc\n.venv/\n.env\n",
  JAVA: "target/\n*.class\n.idea/\n",
  GENERAL: ".DS_Store\n*.log\n.env\n",
};

export async function GET() {
  const user = await requireUser();
  const repositories = await prisma.repository.findMany({
    where: { OR: [{ ownerId: user.id }, { visibility: "PUBLIC" }] },
    orderBy: { updatedAt: "desc" },
    include: {
      owner: { select: { id: true, name: true } },
      _count: { select: { commits: true, issues: true, pullRequests: true } },
    },
  });
  return success(repositories);
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = repositorySchema.parse(await request.json());

    const files: { path: string; content: string }[] = [];
    if (input.initReadme) {
      files.push({
        path: "README.md",
        content: `# ${input.name}\n\n${input.description || "A project hosted on DevSphere."}\n\n## Getting started\n\nDescribe how to run this project here.\n`,
      });
    }
    if (input.license !== "NONE") {
      const template = LICENSES[input.license] || LICENSES.MIT;
      files.push({ path: "LICENSE", content: template.replace("{year}", String(new Date().getFullYear())).replace("{name}", user.name) });
    }
    if (input.gitignore !== "NONE") {
      files.push({ path: ".gitignore", content: GITIGNORE[input.gitignore] || GITIGNORE.GENERAL });
    }

    const sha = makeSha(`initial:${input.name}:${user.id}`);
    const repository = await prisma.repository.create({
      data: {
        ownerId: user.id,
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        defaultBranch: "main",
        currentBranch: "main",
        files: {
          create: files.map((file) => ({ path: file.path, content: file.content, branch: "main", blobHash: blobHash(file.content) })),
        },
        branches: { create: { name: "main", headSha: sha } },
        commits: {
          create: {
            sha,
            message: "Initial commit",
            authorId: user.id,
            branch: "main",
            snapshot: createSnapshot(files),
          },
        },
      },
      include: { branches: true },
    });
    return success(repository, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the repository name and options." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
