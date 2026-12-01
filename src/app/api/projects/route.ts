import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { projectSchema } from "@/lib/validations";
import { languageById } from "@/lib/utils";

export async function GET() {
  const user = await requireUser();
  const projects = await prisma.project.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { files: true } } },
  });
  return success(projects);
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = projectSchema.parse(await request.json());
    const project = await prisma.project.create({
      data: {
        userId: user.id,
        name: input.name,
        language: input.language,
        description: input.description,
        files: {
          create: input.files?.length
            ? input.files
            : [{ path: `main${languageById(input.language).extension}`, content: "", language: input.language }],
        },
      },
      include: { files: true },
    });
    return success(project, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the project name and language." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
