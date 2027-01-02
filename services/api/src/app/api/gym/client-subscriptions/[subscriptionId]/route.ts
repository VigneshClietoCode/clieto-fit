import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { addDays, calculateGymMembershipCharge } from "@/lib/subscriptions";

type RouteContext = { params: Promise<{ subscriptionId: string }> };

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("renew"), startAt: z.coerce.date().optional(), autoRenew: z.boolean().optional() }),
  z.object({ action: z.literal("extend"), days: z.number().int().positive().max(3650) }),
  z.object({ action: z.literal("cancel"), reason: z.string().trim().max(2000).optional() }),
  z.object({ action: z.literal("reactivate") }),
  z.object({ action: z.literal("upgrade"), planId: z.string().cuid() }),
  z.object({ action: z.literal("downgrade"), planId: z.string().cuid() }),
]);

async function subscriptionAction(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const { subscriptionId } = await context.params;
    const existing = await db.clientSubscription.findFirst({
      where: { id: subscriptionId, gymId: principal.gymId },
      include: { plan: true },
    });
    if (!existing) throw new ApiError("Client subscription not found.", 404);
    const input = actionSchema.parse(await readJson(request));

    if (input.action === "renew") {
      const base = existing.endAt && existing.endAt > new Date() ? existing.endAt : new Date();
      const endAt = addDays(base, existing.plan.durationDays);
      const charge = calculateGymMembershipCharge(
        existing.plan.promotionalAmountMinor ?? existing.plan.amountMinor,
        existing.plan.joiningFeeMinor,
        existing.plan.taxPercentMinor,
        0,
        existing.plan.personalTrainingIncluded ? existing.plan.personalTrainingFeeMinor : 0,
      );
      const updated = await db.clientSubscription.update({
        where: { id: existing.id },
        data: {
          status: "ACTIVE",
          expectedAmountMinor: charge.amountMinor,
          startAt: input.startAt ?? base,
          endAt,
          graceEndsAt: existing.plan.gracePeriodDays > 0 ? addDays(endAt, existing.plan.gracePeriodDays) : null,
          cancelledAt: null,
          cancelAt: null,
          suspendedAt: null,
          ...(input.autoRenew !== undefined ? { autoRenew: input.autoRenew } : {}),
        },
      });
      await db.subscriptionHistory.create({
        data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: existing.id, actorId: principal.id, eventType: "SUBSCRIPTION_RENEWED", fromStatus: existing.status, toStatus: "ACTIVE" },
      });
      return NextResponse.json({ subscription: updated });
    }

    if (input.action === "extend") {
      const base = existing.endAt ?? new Date();
      const endAt = addDays(base, input.days);
      const updated = await db.clientSubscription.update({
        where: { id: existing.id },
        data: { endAt, status: existing.status === "EXPIRED" ? "ACTIVE" : existing.status, graceEndsAt: existing.plan.gracePeriodDays > 0 ? addDays(endAt, existing.plan.gracePeriodDays) : null },
      });
      await db.subscriptionHistory.create({
        data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: existing.id, actorId: principal.id, eventType: "SUBSCRIPTION_EXTENDED", fromStatus: existing.status, toStatus: updated.status, reason: `Extended by ${input.days} days` },
      });
      return NextResponse.json({ subscription: updated });
    }

    if (input.action === "cancel") {
      const updated = await db.clientSubscription.update({
        where: { id: existing.id },
        data: { status: "CANCELLED", cancelledAt: new Date(), cancelAt: new Date() },
      });
      await db.subscriptionHistory.create({
        data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: existing.id, actorId: principal.id, eventType: "SUBSCRIPTION_CANCELLED", fromStatus: existing.status, toStatus: "CANCELLED", reason: input.reason },
      });
      await db.auditLog.create({
        data: { actorId: principal.id, action: "client_subscription.cancelled", entityType: "ClientSubscription", entityId: existing.id },
      });
      return NextResponse.json({ subscription: updated });
    }

    if (input.action === "reactivate") {
      const updated = await db.clientSubscription.update({
        where: { id: existing.id },
        data: { status: "ACTIVE", suspendedAt: null, cancelledAt: null, cancelAt: null },
      });
      await db.subscriptionHistory.create({
        data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: existing.id, actorId: principal.id, eventType: "SUBSCRIPTION_REACTIVATED", fromStatus: existing.status, toStatus: "ACTIVE" },
      });
      return NextResponse.json({ subscription: updated });
    }

    const plan = await db.gymMembershipPlan.findFirst({
      where: { id: input.planId, gymId: principal.gymId, active: true },
    });
    if (!plan) throw new ApiError("Active membership plan not found.", 404);
    const charge = calculateGymMembershipCharge(
      plan.promotionalAmountMinor ?? plan.amountMinor,
      plan.joiningFeeMinor,
      plan.taxPercentMinor,
      0,
      plan.personalTrainingIncluded ? plan.personalTrainingFeeMinor : 0,
    );
    const updated = await db.clientSubscription.update({
      where: { id: existing.id },
      data: {
        planId: plan.id,
        expectedAmountMinor: charge.amountMinor,
        endAt: addDays(existing.endAt ?? new Date(), plan.durationDays - existing.plan.durationDays),
      },
    });
    await db.subscriptionHistory.create({
      data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: existing.id, actorId: principal.id, eventType: input.action === "upgrade" ? "SUBSCRIPTION_UPGRADED" : "SUBSCRIPTION_DOWNGRADED", fromStatus: existing.status, toStatus: updated.status },
    });
    return NextResponse.json({ subscription: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(subscriptionAction);
