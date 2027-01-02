import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { requirePlatformFeature } from "@/lib/subscriptions";

const accessDaySchema = z.enum([
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
]);

const planSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(4000).default(""),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "CUSTOM"]),
  durationDays: z.number().int().positive().max(3650),
  amountMinor: z.number().int().nonnegative().max(100_000_000),
  joiningFeeMinor: z.number().int().nonnegative().max(100_000_000).default(0),
  currency: z.string().length(3).default("INR"),
  taxPercentMinor: z.number().int().nonnegative().max(100000).default(0),
  trialDays: z.number().int().nonnegative().max(365).default(0),
  gracePeriodDays: z.number().int().nonnegative().max(365).default(0),
  includedServices: z.array(z.string().trim().min(1).max(200)).max(100).default([]),
  accessType: z.enum(["FULL_ACCESS", "LIMITED_ACCESS"]).default("FULL_ACCESS"),
  gymAccessTiming: z.enum(["ALL_DAY", "MORNING", "EVENING"]).default("ALL_DAY"),
  weeklyAccess: z.enum(["ALL_DAYS", "WEEKDAYS", "SELECTED_DAYS"]).default("ALL_DAYS"),
  accessDays: z.array(accessDaySchema).max(7).default([]).refine(
    (days) => new Set(days).size === days.length,
    "Access days must not contain duplicates.",
  ),
  personalTrainingIncluded: z.boolean().default(false),
  personalTrainingFeeMinor: z.number().int().nonnegative().max(100_000_000).optional(),
  groupClassesIncluded: z.boolean().default(false),
  lockerAccessIncluded: z.boolean().default(false),
  renewalPolicy: z.enum(["MANUAL", "AUTO"]).default("MANUAL"),
  cancellationPolicy: z.enum(["IMMEDIATE", "AT_PERIOD_END"]).default("AT_PERIOD_END"),
  active: z.boolean().default(true),
  promotionalAmountMinor: z.number().int().nonnegative().nullable().optional(),
  promotionStartsAt: z.coerce.date().nullable().optional(),
  promotionEndsAt: z.coerce.date().nullable().optional(),
}).superRefine((plan, context) => {
  if (plan.weeklyAccess === "SELECTED_DAYS" && plan.accessDays.length === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["accessDays"],
      message: "Choose at least one day for selected weekly access.",
    });
  }
  if (plan.weeklyAccess !== "SELECTED_DAYS" && plan.accessDays.length > 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["accessDays"],
      message: "Access days can only be set for selected weekly access.",
    });
  }
  if (plan.personalTrainingIncluded && plan.personalTrainingFeeMinor === undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["personalTrainingFeeMinor"],
      message: "Enter the Personal Training (PT) charges.",
    });
  }
}).transform((plan) => ({
  ...plan,
  personalTrainingFeeMinor: plan.personalTrainingFeeMinor ?? 0,
}));

async function listPlans() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    await requirePlatformFeature(principal.gymId, "gym.membership_plans");
    const plans = await db.gymMembershipPlan.findMany({
      where: { gymId: principal.gymId },
      include: { _count: { select: { clientSubscriptions: true } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ plans });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createPlan(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    await requirePlatformFeature(principal.gymId, "gym.membership_plans");
    const input = planSchema.parse(await readJson(request));
    const plan = await db.$transaction(async (transaction) => {
      const created = await transaction.gymMembershipPlan.create({
        data: { ...input, gymId: principal.gymId! },
      });
      await transaction.auditLog.create({
        data: {
          actorId: principal.id,
          action: "gym_membership_plan.created",
          entityType: "GymMembershipPlan",
          entityId: created.id,
        },
      });
      return created;
    });
    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(listPlans);
export const POST = withDatabaseRoute(createPlan);
