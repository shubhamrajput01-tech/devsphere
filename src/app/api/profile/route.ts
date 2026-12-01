import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

export async function GET() {
  try {
    const user = await requireUser();
    const [profile, fullUser] = await Promise.all([
      prisma.profile.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} }),
      prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    ]);
    const [goals, achievements, media, counts] = await Promise.all([
      prisma.learningGoal.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
      prisma.achievement.findMany({ where: { userId: user.id }, orderBy: { earnedAt: "desc" } }),
      prisma.mediaAsset.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
      Promise.all([
        prisma.submission.count({ where: { userId: user.id } }),
        prisma.project.count({ where: { userId: user.id } }),
        prisma.repository.count({ where: { ownerId: user.id } }),
        prisma.post.count({ where: { authorId: user.id } }),
        prisma.follow.count({ where: { followerId: user.id } }),
        prisma.follow.count({ where: { followingId: user.id } }),
      ]),
    ]);
    return success({
      user: { id: fullUser.id, name: fullUser.name, email: fullUser.email, role: fullUser.role, avatarUrl: fullUser.avatarUrl, skillLevel: fullUser.skillLevel, interests: fullUser.interests, goals: fullUser.goals, preferredLanguage: fullUser.preferredLanguage, careerGoal: fullUser.careerGoal, onboarded: fullUser.onboarded, emailVerified: fullUser.emailVerified },
      profile,
      goals,
      achievements,
      media,
      counts: { submissions: counts[0], projects: counts[1], repositories: counts[2], posts: counts[3], following: counts[4], followers: counts[5] },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

const schema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  avatarUrl: z.string().url().max(500).optional().nullable(),
  headline: z.string().trim().max(200).optional().nullable(),
  about: z.string().trim().max(5000).optional().nullable(),
  location: z.string().trim().max(150).optional().nullable(),
  website: z.string().trim().max(300).optional().nullable(),
  github: z.string().trim().max(300).optional().nullable(),
  linkedin: z.string().trim().max(300).optional().nullable(),
  skills: z.string().trim().max(1000).optional().nullable(),
  languages: z.string().trim().max(1000).optional().nullable(),
  education: z.string().trim().max(2000).optional().nullable(),
  experience: z.string().trim().max(3000).optional().nullable(),
  certificates: z.string().trim().max(2000).optional().nullable(),
  showcase: z.string().trim().max(1000).optional().nullable(),
  isPublic: z.boolean().optional(),
  skillLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).optional().nullable(),
  interests: z.string().trim().max(500).optional().nullable(),
  goals: z.string().trim().max(1000).optional().nullable(),
  preferredLanguage: z.string().trim().max(50).optional().nullable(),
  careerGoal: z.string().trim().max(300).optional().nullable(),
});

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = schema.parse(await request.json());
    const profileFields = ["headline", "about", "location", "website", "github", "linkedin", "skills", "languages", "education", "experience", "certificates", "showcase", "isPublic"] as const;
    const userFields = ["name", "avatarUrl", "skillLevel", "interests", "goals", "preferredLanguage", "careerGoal"] as const;
    const profileData: Record<string, unknown> = {};
    const userData: Record<string, unknown> = {};
    for (const key of profileFields) if (key in input) profileData[key] = input[key];
    for (const key of userFields) if (key in input) userData[key] = input[key];

    const [updatedUser, updatedProfile] = await Promise.all([
      Object.keys(userData).length ? prisma.user.update({ where: { id: user.id }, data: userData }) : Promise.resolve(null),
      prisma.profile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...profileData },
        update: profileData,
      }),
    ]);
    return success({ user: updatedUser, profile: updatedProfile });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid profile data." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
