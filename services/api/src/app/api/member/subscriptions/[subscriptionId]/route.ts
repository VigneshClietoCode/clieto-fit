import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

type RouteContext = { params: Promise<{ subscriptionId: string }> };

const requestSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
});

async function requestCancellation(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const { subscriptionId } = await context.params;
    const subscription = await db.clientSubscription.findFirst({
      where: { id: subscriptionId, gymId: principal.gymId, memberId: principal.id },
      include: { plan: true },
    });
    if (!subscription) throw new ApiError("Subscription not found.", 404);
    if (subscription.status === "CANCELLED") throw new ApiError("Subscription is already cancelled.", 409);
    const input = requestSchema.parse(await readJson(request));
    if (subscription.plan.cancellationPolicy === "IMMEDIATE") {
      throw new ApiError("This plan does not allow a member cancellation request.", 403);
    }
    const notification = await db.notificationRecord.create({
      data: {
        recipientId: principal.id,
        gymId: principal.gymId,
        channel: "IN_APP",
        type: "MEMBERSHIP_CANCELLATION_REQUEST",
        entityType: "ClientSubscription",
        entityId: subscription.id,
        failureReason: input.reason,
      },
    });
    await db.subscriptionHistory.create({
      data: {
        billingLevel: "GYM_CLIENT",
        clientSubscriptionId: subscription.id,
        actorId: principal.id,
        eventType: "CANCELLATION_REQUESTED",
        fromStatus: subscription.status,
        toStatus: subscription.status,
        reason: input.reason,
      },
    });
    return NextResponse.json({ request: notification });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(requestCancellation);
