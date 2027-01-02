import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

type RouteContext = { params: Promise<{ planId: string }> };

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(4000).optional(),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "CUSTOM"]).optional(),
  durationDays: z.number().int().positive().max(3650).optional(),
  amountMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  currency: z.string().length(3).optional(),
  trialDays: z.number().int().nonnegative().max(365).optional(),
  gracePeriodDays: z.number().int().nonnegative().max(365).optional(),
  clientLimit: z.number().int().positive().max(1_000_000).nullable().optional(),
  active: z.boolean().optional(),
  promotionalAmountMinor: z.number().int().nonnegative().nullable().optional(),
  promotionStartsAt: z.coerce.date().nullable().optional(),
  promotionEndsAt: z.coerce.date().nullable().optional(),
  entitlements: z.array(z.object({
    featureCode: z.string().trim().min(1).max(100),
    enabled: z.boolean().default(true),
    limitValue: z.number().int().positive().nullable().optional(),
  })).optional(),
}).refine((value) => Object.keys(value).length > 0);

async function patchPlan(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN"]);
    const { planId } = await context.params;
    const existing = await db.platformSubscriptionPlan.findUnique({ where: { id: planId } });
    if (!existing) throw new ApiError("Subscription plan not found.", 404);
    const input = updateSchema.parse(await readJson(request));
    const plan = await db.$transaction(async (transaction) => {
      const { entitlements, ...planFields } = input;
      const updated = await transaction.platformSubscriptionPlan.update({
        where: { id: planId },
        data: planFields,
      });
      if (entitlements) {
        await transaction.platformPlanEntitlement.updateMany({
          where: { planId },
          data: { enabled: false },
        });
        for (const entitlement of entitlements) {
          await transaction.subscriptionFeature.upsert({
            where: { code: entitlement.featureCode },
            update: { active: true },
            create: { code: entitlement.featureCode, name: entitlement.featureCode },
          });
          await transaction.platformPlanEntitlement.upsert({
            where: {
              planId_featureCode: { planId, featureCode: entitlement.featureCode },
            },
            update: {
              enabled: entitlement.enabled,
              limitValue: entitlement.limitValue ?? null,
            },
            create: {
              planId,
              featureCode: entitlement.featureCode,
              enabled: entitlement.enabled,
              limitValue: entitlement.limitValue ?? null,
            },
          });
        }
      }
      await transaction.auditLog.create({
        data: { actorId: principal.id, action: "platform_subscription_plan.updated", entityType: "PlatformSubscriptionPlan", entityId: planId },
      });
      return updated;
    });
    return NextResponse.json({ plan });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(patchPlan);

async function deletePlan(_request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN"]);
    const { planId } = await context.params;

    await db.$transaction(async (transaction) => {
      const existing = await transaction.platformSubscriptionPlan.findUnique({
        where: { id: planId },
        select: {
          id: true,
          _count: { select: { gymSubscriptions: true } },
        },
      });
      if (!existing) throw new ApiError("Subscription plan not found.", 404);
      if (existing._count.gymSubscriptions > 0) {
        throw new ApiError(
          "This plan is assigned to existing gym subscriptions and cannot be deleted. Deactivate it to prevent new assignments.",
          409,
        );
      }

      await transaction.platformSubscriptionPlan.delete({ where: { id: planId } });
      await transaction.auditLog.create({
        data: {
          actorId: principal.id,
          action: "platform_subscription_plan.deleted",
          entityType: "PlatformSubscriptionPlan",
          entityId: planId,
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const DELETE = withDatabaseRoute(deletePlan);
