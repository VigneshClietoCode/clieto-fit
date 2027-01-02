import { NextResponse } from "next/server";
import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

async function getSubscriptionRequest() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);

    const request = await db.platformSubscriptionRequest.findUnique({
      where: { pendingGymId: principal.gymId },
      select: { id: true, status: true, createdAt: true },
    });
    return NextResponse.json({ request });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createSubscriptionRequest() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = principal.gymId;
    if (!gymId) throw new ApiError("Gym access is required.", 403);

    const existing = await db.platformSubscriptionRequest.findUnique({
      where: { pendingGymId: gymId },
      select: { id: true },
    });
    if (existing) {
      throw new ApiError("A platform subscription request is already pending.", 409);
    }

    const request = await db.$transaction(async (transaction) => {
      const created = await transaction.platformSubscriptionRequest.create({
        data: {
          gymId,
          requestedById: principal.id,
          pendingGymId: gymId,
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId: principal.id,
          action: "platform_subscription_request.created",
          entityType: "PlatformSubscriptionRequest",
          entityId: created.id,
        },
      });
      return created;
    });

    return NextResponse.json({ request }, { status: 201 });
  } catch (error) {
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : undefined;
    if (code === "P2002" || code === "23505") {
      return handleApiError(new ApiError("A platform subscription request is already pending.", 409));
    }
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getSubscriptionRequest);
export const POST = withDatabaseRoute(createSubscriptionRequest);
