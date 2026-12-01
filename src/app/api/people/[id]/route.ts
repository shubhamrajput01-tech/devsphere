import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, requireUser, success } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  action: z.enum(["FOLLOW", "UNFOLLOW", "CONNECT", "ACCEPT", "REJECT", "CANCEL"]),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const users = await prisma.user.findMany({
      where: {
        id: { not: user.id },
        ...(query ? { OR: [
          { name: { contains: query } },
          { profile: { headline: { contains: query } } },
          { profile: { skills: { contains: query } } },
        ] } : {}),
      },
      take: 30,
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, role: true, avatarUrl: true,
        profile: { select: { headline: true, skills: true, github: true } },
        _count: { select: { following: true, followers: true, submissions: true } },
      },
    });
    const [following, connections] = await Promise.all([
      prisma.follow.findMany({ where: { followerId: user.id }, select: { followingId: true } }),
      prisma.connection.findMany({ where: { OR: [{ requesterId: user.id }, { receiverId: user.id }] } }),
    ]);
    const followingIds = new Set(following.map((item) => item.followingId));
    return success(users.map((item) => {
      const connection = connections.find((c) => c.requesterId === item.id || c.receiverId === item.id);
      return {
        ...item,
        followed: followingIds.has(item.id),
        connectionStatus: connection ? `${connection.status}:${connection.requesterId === user.id ? "sent" : "received"}` : null,
      };
    }));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    if (id === user.id) throw new Error("You cannot do that to yourself.");
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!target) throw new Error("Developer not found.");
    const input = schema.parse(await request.json());
    const { notify } = await import("@/lib/notify");

    if (input.action === "FOLLOW") {
      await prisma.follow.upsert({ where: { followerId_followingId: { followerId: user.id, followingId: id } }, create: { followerId: user.id, followingId: id }, update: {} });
      await notify(id, "FOLLOW", "New follower", `${user.name} started following you.`, "/community");
      return success({ followed: true }, 201);
    }
    if (input.action === "UNFOLLOW") {
      await prisma.follow.deleteMany({ where: { followerId: user.id, followingId: id } });
      return success({ followed: false });
    }
    if (input.action === "CONNECT") {
      await prisma.connection.upsert({
        where: { requesterId_receiverId: { requesterId: user.id, receiverId: id } },
        create: { requesterId: user.id, receiverId: id, status: "PENDING" },
        update: { status: "PENDING" },
      });
      await notify(id, "CONNECTION", "Connection request", `${user.name} wants to connect.`, "/community");
      return success({ connectionStatus: "PENDING:sent" }, 201);
    }
    if (input.action === "ACCEPT") {
      const connection = await prisma.connection.findFirst({ where: { requesterId: id, receiverId: user.id, status: "PENDING" } });
      if (!connection) throw new Error("Connection request not found.");
      await prisma.connection.update({ where: { id: connection.id }, data: { status: "ACCEPTED" } });
      await notify(id, "CONNECTION", "Connection accepted", `${user.name} accepted your request.`, "/community");
      return success({ connectionStatus: "ACCEPTED:received" });
    }
    if (input.action === "REJECT" || input.action === "CANCEL") {
      await prisma.connection.deleteMany({
        where: input.action === "CANCEL"
          ? { requesterId: user.id, receiverId: id }
          : { requesterId: id, receiverId: user.id, status: "PENDING" },
      });
      return success({ connectionStatus: null });
    }
    return success({});
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: { message: "Invalid action." } }, { status: 400 });
    }
    return errorResponse(error);
  }
}
