import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

const updateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark-viewed") }),
  z.object({ action: z.literal("handle"), requestId: z.string().cuid() }),
]);

async function getSubscriptionRequests() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN"]);
    const [requests, pendingCount] = await Promise.all([
      db.platformSubscriptionRequest.findMany({
        where: { status: "PENDING" },
        include: {
          gym: { select: { id: true, name: true, code: true, timezone: true } },
          requestedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      db.platformSubscriptionRequest.count({
        where: { status: "PENDING" },
      }),
    ]);
    return NextResponse.json({ requests, pendingCount });
  } catch (error) {
    return handleApiError(error);
  }
}

async function updateSubscriptionRequest(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN"]);
    const input = updateSchema.parse(await readJson(request));

    if (input.action === "mark-viewed") {
      const result = await db.platformSubscriptionRequest.updateMany({
        where: { status: "PENDING", viewedAt: null },
        data: { viewedAt: new Date() },
      });
      return NextResponse.json({ updated: result.count });
    }

    const updated = await db.$transaction(async (transaction) => {
      const existing = await transaction.platformSubscriptionRequest.findUnique({
        where: { id: input.requestId },
        select: { id: true, status: true, viewedAt: true, pendingGymId: true },
      });
      if (!existing) throw new ApiError("Subscription request not found.", 404);
      if (existing.status === "HANDLED") return existing;
      if (existing.status !== "PENDING" || !existing.pendingGymId) {
        throw new ApiError("This subscription request is no longer pending.", 409);
      }

      const now = new Date();
      const handled = await transaction.platformSubscriptionRequest.update({
        where: { id: input.requestId },
        data: {
          status: "HANDLED",
          viewedAt: existing.viewedAt ?? now,
          handledAt: now,
          pendingGymId: null,
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId: principal.id,
          action: "platform_subscription_request.handled",
          entityType: "PlatformSubscriptionRequest",
          entityId: input.requestId,
        },
      });
      return handled;
    });

    return NextResponse.json({ request: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getSubscriptionRequests);
export const PATCH = withDatabaseRoute(updateSubscriptionRequest);
