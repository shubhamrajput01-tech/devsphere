import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { onboardingSchema } from "@/lib/validations";
import { stringify } from "@/lib/utils";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = onboardingSchema.parse(await request.json());
    await prisma.user.update({
      where: { id: user.id },
      data: {
        onboarded: true,
        skillLevel: input.skillLevel,
        interests: stringify(input.interests),
        goals: input.goals,
        preferredLanguage: input.preferredLanguage,
        careerGoal: input.careerGoal,
      },
    });
    await prisma.profile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        languages: stringify(input.languages),
        skills: stringify(input.interests),
        headline: `${input.skillLevel.charAt(0) + input.skillLevel.slice(1).toLowerCase()} developer`,
        isPublic: true,
      },
      update: { languages: stringify(input.languages), skills: stringify(input.interests) },
    });
    await notify(user.id, "LEARNING", "Your workspace is ready", "Complete a lesson or solve a problem to start building your streak.");
    return success({ onboarded: true });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Please complete every onboarding field." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
