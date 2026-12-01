import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  language: z.string().optional(),
  description: z.string().max(500).optional(),
  files: z.array(z.object({ path: z.string().min(1), content: z.string(), language: z.string() })).optional(),
});

type Context = { params: Promise<{ id: string }> };

async function owned(id: string, userId: string) {
  const project = await prisma.project.findFirst({ where: { id, userId }, include: { files: true } });
  if (!project) throw new ApiError("Project not found.", 404);
  return project;
}

export async function GET(_request: Request, context: Context) {
  const user = await requireUser();
  const project = await owned((await context.params).id, user.id);
  return success(project);
}

export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const id = (await context.params).id;
    const project = await owned(id, user.id);
    const input = updateSchema.parse(await request.json());

    const updated = await prisma.$transaction(async (tx) => {
      if (input.files) {
        for (const file of input.files) {
          await tx.projectFile.upsert({
            where: { projectId_path: { projectId: id, path: file.path } },
            create: { projectId: id, path: file.path, content: file.content, language: file.language },
            update: { content: file.content, language: file.language },
          });
        }
        const paths = input.files.map((file) => file.path);
        await tx.projectFile.deleteMany({ where: { projectId: id, path: { notIn: paths } } });
      }
      return tx.project.update({
        where: { id },
        data: {
          name: input.name,
          language: input.language,
          description: input.description,
          ...(input.files ? { updatedAt: new Date() } : {}),
        },
        include: { files: true },
      });
    });

    return success(updated);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid project update." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await requireUser();
    const id = (await context.params).id;
    await owned(id, user.id);
    await prisma.project.delete({ where: { id } });
    return success({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
