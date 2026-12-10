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
      const updated = await transaction.platformSubscriptionPlan.update({
        where: { id: planId },
        data: input,
      });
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
