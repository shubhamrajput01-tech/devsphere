import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { companySchema } from "@/lib/validations";

export async function GET() {
  const user = await requireUser();
  const companies = await prisma.company.findMany({ where: { ownerId: user.id }, orderBy: { createdAt: "desc" } });
  return success(companies);
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    if (user.role !== "RECRUITER") throw new Error("Recruiter access required.");
    const input = companySchema.parse(await request.json());
    const company = await prisma.company.create({
      data: {
        ownerId: user.id,
        name: input.name,
        description: input.description,
        website: input.website,
      },
    });
    return success(company, 201);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the company fields." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
