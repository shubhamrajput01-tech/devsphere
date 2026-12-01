import { NextResponse } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, rateLimit, requireUser, success } from "@/lib/auth";
import { runCode } from "@/lib/executor";
import { executeSchema } from "@/lib/validations";
import { remoteExecutorConfigured } from "@/lib/judge";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    rateLimit(`execute:${user.id}`, 40, 60 * 1000);
    const input = executeSchema.parse(await request.json());
    const result = await runCode(input.code, input.language, input.input, input.timeout);
    return success({
      ...result,
      sandbox: input.language === "javascript" && !remoteExecutorConfigured() ? "local-vm" : "isolated-service",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the code and execution settings." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
