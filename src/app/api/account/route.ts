import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, destroySession, errorResponse, requireUser, success, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { accountSchema, passwordChangeSchema } from "@/lib/validations";
import { hashPassword } from "@/lib/auth";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = accountSchema.parse(await request.json());
    if (input.email && input.email !== user.email) {
      const taken = await prisma.user.findUnique({ where: { email: input.email } });
      if (taken) throw new ApiError("That email is already in use.", 409);
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: input.name,
        email: input.email,
        avatarUrl: input.avatarUrl,
        ...(input.email ? { emailVerified: false } : {}),
      },
      select: { id: true, name: true, email: true, avatarUrl: true, emailVerified: true },
    });
    return success(updated);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Check the account fields." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const ownedRepos = await prisma.repository.findMany({ where: { ownerId: user.id }, select: { id: true } });
    const repoIds = ownedRepos.map((repo) => repo.id);
    await prisma.$transaction(async (tx) => {
      await tx.commit.deleteMany({ where: { repositoryId: { in: repoIds } } });
      await tx.branch.deleteMany({ where: { repositoryId: { in: repoIds } } });
      await tx.repoFile.deleteMany({ where: { repositoryId: { in: repoIds } } });
      await tx.issueComment.deleteMany({ where: { issue: { repositoryId: { in: repoIds } } } });
      await tx.issue.deleteMany({ where: { repositoryId: { in: repoIds } } });
      await tx.pRComment.deleteMany({ where: { pullRequest: { repositoryId: { in: repoIds } } } });
      await tx.pullRequest.deleteMany({ where: { repositoryId: { in: repoIds } } });
      await tx.repository.deleteMany({ where: { ownerId: user.id } });
      await tx.job.deleteMany({ where: { recruiterId: user.id } });
      await tx.company.deleteMany({ where: { ownerId: user.id } });
      await tx.application.deleteMany({ where: { applicantId: user.id } });
      await tx.submission.deleteMany({ where: { userId: user.id } });
      await tx.project.deleteMany({ where: { userId: user.id } });
      await tx.post.deleteMany({ where: { authorId: user.id } });
      await tx.comment.deleteMany({ where: { authorId: user.id } });
      await tx.like.deleteMany({ where: { userId: user.id } });
      await tx.save.deleteMany({ where: { userId: user.id } });
      await tx.follow.deleteMany({ where: { followerId: user.id } });
      await tx.follow.deleteMany({ where: { followingId: user.id } });
      await tx.connection.deleteMany({ where: { requesterId: user.id } });
      await tx.connection.deleteMany({ where: { receiverId: user.id } });
      await tx.userProgress.deleteMany({ where: { userId: user.id } });
      await tx.userRoadmap.deleteMany({ where: { userId: user.id } });
      await tx.learningGoal.deleteMany({ where: { userId: user.id } });
      await tx.achievement.deleteMany({ where: { userId: user.id } });
      await tx.notification.deleteMany({ where: { userId: user.id } });
      await tx.notificationPreference.deleteMany({ where: { userId: user.id } });
      await tx.verificationToken.deleteMany({ where: { userId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.profile.deleteMany({ where: { userId: user.id } });
      await tx.user.delete({ where: { id: user.id } });
    });
    await destroySession();
    return success({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
