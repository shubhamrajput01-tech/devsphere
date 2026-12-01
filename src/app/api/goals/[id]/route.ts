import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    const goal = await prisma.learningGoal.findFirst({ where: { id, userId: user.id } });
    if (!goal) throw new Error("Goal not found.");
    const body = (await request.json()) as { completed?: boolean; text?: string };
    return success(await prisma.learningGoal.update({
      where: { id },
      data: {
        completed: body.completed ?? goal.completed,
        text: body.text?.trim() ? body.text.trim().slice(0, 300) : goal.text,
      },
    }));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    await prisma.learningGoal.deleteMany({ where: { id, userId: user.id } });
    return success({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
