import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { askAI } from "@/lib/ai";
import { aiSchema } from "@/lib/validations";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = aiSchema.parse(await request.json());
    const answer = await askAI({
      userId: user.id,
      mode: input.mode,
      question: input.question,
      code: input.code,
      selection: input.selection,
      language: input.language,
      hintLevel: input.hintLevel,
      history: input.history,
    });
    return success({ answer });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check your question and try again." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
