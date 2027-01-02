import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { requirePlatformFeature } from "@/lib/subscriptions";

type RouteContext = { params: Promise<{ planId: string }> };

const accessDaySchema = z.enum([
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
]);

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(4000).optional(),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "CUSTOM"]).optional(),
  durationDays: z.number().int().positive().max(3650).optional(),
  amountMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  joiningFeeMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  currency: z.string().length(3).optional(),
  taxPercentMinor: z.number().int().nonnegative().max(100000).optional(),
  trialDays: z.number().int().nonnegative().max(365).optional(),
  gracePeriodDays: z.number().int().nonnegative().max(365).optional(),
  includedServices: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  accessType: z.enum(["FULL_ACCESS", "LIMITED_ACCESS"]).optional(),
  gymAccessTiming: z.enum(["ALL_DAY", "MORNING", "EVENING"]).optional(),
  weeklyAccess: z.enum(["ALL_DAYS", "WEEKDAYS", "SELECTED_DAYS"]).optional(),
  accessDays: z.array(accessDaySchema).max(7).optional().refine(
    (days) => days === undefined || new Set(days).size === days.length,
    "Access days must not contain duplicates.",
  ),
  personalTrainingIncluded: z.boolean().optional(),
  personalTrainingFeeMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  groupClassesIncluded: z.boolean().optional(),
  lockerAccessIncluded: z.boolean().optional(),
  renewalPolicy: z.enum(["MANUAL", "AUTO"]).optional(),
  cancellationPolicy: z.enum(["IMMEDIATE", "AT_PERIOD_END"]).optional(),
  active: z.boolean().optional(),
  promotionalAmountMinor: z.number().int().nonnegative().nullable().optional(),
  promotionStartsAt: z.coerce.date().nullable().optional(),
  promotionEndsAt: z.coerce.date().nullable().optional(),
}).superRefine((value, context) => {
  if (value.personalTrainingIncluded && value.personalTrainingFeeMinor === undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["personalTrainingFeeMinor"],
      message: "Enter the Personal Training (PT) charges.",
    });
  }
}).refine((value) => Object.keys(value).length > 0);

async function patchPlan(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    await requirePlatformFeature(principal.gymId, "gym.membership_plans");
    const { planId } = await context.params;
    const existing = await db.gymMembershipPlan.findFirst({
      where: { id: planId, gymId: principal.gymId },
    });
    if (!existing) throw new ApiError("Membership plan not found.", 404);
    const input = updateSchema.parse(await readJson(request));
    const weeklyAccess = input.weeklyAccess ?? existing.weeklyAccess;
    const accessDays = input.accessDays ?? existing.accessDays;
    if (weeklyAccess === "SELECTED_DAYS" && accessDays.length === 0) {
      throw new ApiError("Choose at least one day for selected weekly access.", 400);
    }
    if (weeklyAccess !== "SELECTED_DAYS" && accessDays.length > 0) {
      throw new ApiError("Access days can only be set for selected weekly access.", 400);
    }
    const plan = await db.$transaction(async (transaction) => {
      const updated = await transaction.gymMembershipPlan.update({
        where: { id: planId },
        data: input,
      });
      await transaction.auditLog.create({
        data: { actorId: principal.id, action: "gym_membership_plan.updated", entityType: "GymMembershipPlan", entityId: planId },
      });
      return updated;
    });
    return NextResponse.json({ plan });
  } catch (error) {
    return handleApiError(error);
  }
}

async function deletePlan(_request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    await requirePlatformFeature(principal.gymId, "gym.membership_plans");
    const { planId } = await context.params;

    await db.$transaction(async (transaction) => {
      const existing = await transaction.gymMembershipPlan.findFirst({
        where: { id: planId, gymId: principal.gymId! },
        select: {
          id: true,
          _count: { select: { clientSubscriptions: true } },
        },
      });
      if (!existing) throw new ApiError("Membership plan not found.", 404);
      if (existing._count.clientSubscriptions > 0) {
        throw new ApiError(
          "This plan has existing memberships and cannot be deleted. Edit it to make it unavailable to members instead.",
          409,
        );
      }

      await transaction.gymMembershipPlan.delete({ where: { id: planId } });
      await transaction.auditLog.create({
        data: {
          actorId: principal.id,
          action: "gym_membership_plan.deleted",
          entityType: "GymMembershipPlan",
          entityId: planId,
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error.code === "P2003" || error.code === "23503")
    ) {
      return handleApiError(new ApiError(
        "This plan has existing memberships and cannot be deleted. Edit it to make it unavailable to members instead.",
        409,
      ));
    }
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(patchPlan);
export const DELETE = withDatabaseRoute(deletePlan);
