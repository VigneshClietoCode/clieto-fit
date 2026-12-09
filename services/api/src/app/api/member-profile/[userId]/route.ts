import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { ensureMemberProfile, memberProfileResponse } from "@/lib/member-profile";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ userId: string }> };

async function getGymMemberProfile(_request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const { userId } = await context.params;
    const member = await db.user.findFirst({
      where: { id: userId, gymId: principal.gymId, role: "USER" },
      select: { id: true },
    });
    if (!member) throw new ApiError("Member not found.", 404);

    const { profile, user } = await ensureMemberProfile(member.id);
    await db.auditLog.create({
      data: {
        actorId: principal.id,
        action: "member.health_profile.viewed",
        entityType: "MemberProfile",
        entityId: profile.id,
      },
    });
    return NextResponse.json(memberProfileResponse(profile, user, user.id));
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getGymMemberProfile);
