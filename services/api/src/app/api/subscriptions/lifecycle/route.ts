import { NextResponse } from "next/server";
import { ApiError, handleApiError } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

async function runLifecycle(request: Request) {
  try {
    const secret = process.env.SUBSCRIPTION_AUTOMATION_SECRET;
    if (!secret || request.headers.get("x-subscription-automation-secret") !== secret) {
      throw new ApiError("Invalid automation secret.", 401);
    }
    const now = new Date();
    const result = await db.$transaction(async (transaction) => {
      const gymSubscriptions = await transaction.gymSubscription.findMany({
        where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "GRACE_PERIOD"] } },
      });
      let gymChanged = 0;
      for (const subscription of gymSubscriptions) {
        if (subscription.status === "TRIAL" && subscription.trialEndsAt && subscription.trialEndsAt <= now) {
          const next = "PENDING";
          await transaction.gymSubscription.update({ where: { id: subscription.id }, data: { status: next } });
          await transaction.subscriptionHistory.create({ data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: subscription.id, eventType: "TRIAL_EXPIRED", fromStatus: subscription.status, toStatus: next } });
          gymChanged++;
        } else if (subscription.status === "ACTIVE" && subscription.currentPeriodEnd && subscription.currentPeriodEnd <= now) {
          const graceDays = await transaction.platformSubscriptionPlan.findUnique({
            where: { id: subscription.planId },
            select: { gracePeriodDays: true },
          });
          const next = (graceDays?.gracePeriodDays ?? 0) > 0 ? "GRACE_PERIOD" : "EXPIRED";
          await transaction.gymSubscription.update({
            where: { id: subscription.id },
            data: { status: next, graceEndsAt: next === "GRACE_PERIOD" ? new Date(now.getTime() + (graceDays?.gracePeriodDays ?? 0) * 86400000) : null },
          });
          await transaction.subscriptionHistory.create({ data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: subscription.id, eventType: next === "GRACE_PERIOD" ? "GRACE_PERIOD_ENTERED" : "SUBSCRIPTION_EXPIRED", fromStatus: subscription.status, toStatus: next } });
          gymChanged++;
        } else if (subscription.status === "GRACE_PERIOD" && subscription.graceEndsAt && subscription.graceEndsAt <= now) {
          await transaction.gymSubscription.update({ where: { id: subscription.id }, data: { status: "EXPIRED" } });
          await transaction.subscriptionHistory.create({ data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: subscription.id, eventType: "SUBSCRIPTION_EXPIRED", fromStatus: "GRACE_PERIOD", toStatus: "EXPIRED" } });
          gymChanged++;
        }
      }

      const clientSubscriptions = await transaction.clientSubscription.findMany({
        where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "GRACE_PERIOD"] } },
        include: { plan: true },
      });
      let clientChanged = 0;
      for (const subscription of clientSubscriptions) {
        if (subscription.status === "TRIAL" && subscription.trialEndsAt && subscription.trialEndsAt <= now) {
          await transaction.clientSubscription.update({ where: { id: subscription.id }, data: { status: "PENDING" } });
          await transaction.subscriptionHistory.create({ data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: subscription.id, eventType: "TRIAL_EXPIRED", fromStatus: "TRIAL", toStatus: "PENDING" } });
          clientChanged++;
        } else if (subscription.status === "ACTIVE" && subscription.endAt && subscription.endAt <= now) {
          const next = subscription.plan.gracePeriodDays > 0 ? "GRACE_PERIOD" : "EXPIRED";
          await transaction.clientSubscription.update({
            where: { id: subscription.id },
            data: { status: next, graceEndsAt: next === "GRACE_PERIOD" ? new Date(now.getTime() + subscription.plan.gracePeriodDays * 86400000) : null },
          });
          await transaction.subscriptionHistory.create({ data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: subscription.id, eventType: next === "GRACE_PERIOD" ? "GRACE_PERIOD_ENTERED" : "SUBSCRIPTION_EXPIRED", fromStatus: "ACTIVE", toStatus: next } });
          clientChanged++;
        } else if (subscription.status === "GRACE_PERIOD" && subscription.graceEndsAt && subscription.graceEndsAt <= now) {
          await transaction.clientSubscription.update({ where: { id: subscription.id }, data: { status: "EXPIRED" } });
          await transaction.subscriptionHistory.create({ data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: subscription.id, eventType: "SUBSCRIPTION_EXPIRED", fromStatus: "GRACE_PERIOD", toStatus: "EXPIRED" } });
          clientChanged++;
        }
      }
      return { gymChanged, clientChanged };
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(runLifecycle);
