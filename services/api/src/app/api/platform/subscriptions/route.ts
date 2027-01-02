import { z } from "zod";
import { NextResponse } from "next/server";
import {
  ApiError,
  handleApiError,
  readJson,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { addDays } from "@/lib/subscriptions";

const planSchema = z.object({
  action: z.literal("create-plan").optional(),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(4000).default(""),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "CUSTOM"]),
  durationDays: z.number().int().positive().max(3650),
  amountMinor: z.number().int().nonnegative().max(100_000_000),
  currency: z.string().length(3).default("INR"),
  trialDays: z.number().int().nonnegative().max(365).default(0),
  gracePeriodDays: z.number().int().nonnegative().max(365).default(0),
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
});

const subscriptionActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set-feature"),
    planId: z.string().cuid(),
    featureCode: z.literal("attendance.static_qr"),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal("assign"),
    gymId: z.string().cuid(),
    planId: z.string().cuid(),
  }),
  z.object({
    action: z.enum(["extend", "suspend", "reactivate", "cancel", "upgrade", "downgrade"]),
    subscriptionId: z.string().cuid(),
    days: z.number().int().positive().max(3650).optional(),
    planId: z.string().cuid().optional(),
  }),
]);

const featureCatalog = [
  { code: "gym.membership_plans", name: "Membership plans", description: "Create and manage gym membership plans." },
  { code: "gym.member_limit", name: "Member limit", description: "Limit the number of gym members." },
  { code: "gym.trainer_management", name: "Trainer management", description: "Create and manage trainer accounts." },
  { code: "gym.attendance", name: "Attendance", description: "Member and trainer attendance management." },
  { code: "attendance.static_qr", name: "Static QR attendance", description: "Member check-in using a permanent gym QR code." },
  { code: "gym.payments_receipts", name: "Payments and receipts", description: "Manage member payments and receipts." },
  { code: "gym.training_diets", name: "Training and diet plans", description: "Create member training and diet plans." },
  { code: "gym.shifts", name: "Shift management", description: "Manage trainer and member shifts." },
  { code: "gym.offers_equipment", name: "Offers and equipment", description: "Manage gym offers and equipment records." },
  { code: "gym.expenditure_management", name: "Expenditure management", description: "Record and report gym expenditures." },
  { code: "gym.monthly_revenue", name: "Monthly revenue", description: "View monthly revenue reports." },
  { code: "gym.advanced_reports", name: "Advanced reports", description: "Access advanced financial and operational reports." },
  { code: "gym.support_tickets", name: "Support tickets", description: "Submit and manage support tickets." },
] as const;

async function getSubscriptions() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN"]);
    await Promise.all(featureCatalog.map((feature) =>
      db.subscriptionFeature.upsert({
        where: { code: feature.code },
        update: { name: feature.name, description: feature.description, active: true },
        create: feature,
      }),
    ));
    const features = await db.subscriptionFeature.findMany({
      where: { active: true },
      select: { code: true, name: true, description: true, active: true },
    });
    const featureOrder = new Map<string, number>(
      featureCatalog.map((feature, index) => [feature.code, index]),
    );
    features.sort((left, right) => {
      const leftIndex = featureOrder.get(left.code);
      const rightIndex = featureOrder.get(right.code);
      if (leftIndex !== undefined || rightIndex !== undefined) {
        if (leftIndex === undefined) return 1;
        if (rightIndex === undefined) return -1;
        return leftIndex - rightIndex;
      }
      return left.name.localeCompare(right.name);
    });
    const [gyms, plans, subscriptions, transactions] = await Promise.all([
      db.gym.findMany({
        select: { id: true, name: true, slug: true, status: true },
        orderBy: { name: "asc" },
      }),
      db.platformSubscriptionPlan.findMany({
        include: {
          entitlements: { include: { feature: { select: { code: true, name: true, description: true } } } },
          _count: { select: { gymSubscriptions: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.gymSubscription.findMany({
        include: { gym: { select: { id: true, name: true, slug: true, timezone: true } }, plan: true },
        orderBy: { updatedAt: "desc" },
      }),
      db.paymentTransaction.findMany({
        where: { billingLevel: "PLATFORM_GYM" },
        include: { gym: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
    ]);
    return NextResponse.json({ gyms, plans, subscriptions, transactions, features });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createSubscriptionResource(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN"]);
    const body = await readJson(request);

    if (typeof body === "object" && body !== null && "action" in body) {
      const input = subscriptionActionSchema.parse(body);
      if (input.action === "set-feature") {
        const plan = await db.platformSubscriptionPlan.findUnique({
          where: { id: input.planId },
          select: { id: true },
        });
        if (!plan) throw new ApiError("Subscription plan not found.", 404);
        await db.$transaction(async (transaction) => {
          await transaction.subscriptionFeature.upsert({
            where: { code: input.featureCode },
            update: { name: "Static QR attendance", active: true },
            create: {
              code: input.featureCode,
              name: "Static QR attendance",
              description: "Member check-in using a permanent gym QR code.",
            },
          });
          await transaction.platformPlanEntitlement.upsert({
            where: {
              planId_featureCode: {
                planId: input.planId,
                featureCode: input.featureCode,
              },
            },
            update: { enabled: input.enabled },
            create: {
              planId: input.planId,
              featureCode: input.featureCode,
              enabled: input.enabled,
            },
          });
          await transaction.auditLog.create({
            data: {
              actorId: principal.id,
              action: input.enabled
                ? "platform_subscription.static_qr_enabled"
                : "platform_subscription.static_qr_disabled",
              entityType: "PlatformSubscriptionPlan",
              entityId: input.planId,
            },
          });
        });
        return NextResponse.json({ ok: true });
      }
      if (input.action === "assign") {
        const [gym, plan] = await Promise.all([
          db.gym.findUnique({ where: { id: input.gymId }, select: { id: true } }),
          db.platformSubscriptionPlan.findFirst({
            where: { id: input.planId, active: true },
          }),
        ]);
        if (!gym) throw new ApiError("Gym not found.", 404);
        if (!plan) throw new ApiError("Active subscription plan not found.", 404);

        const now = new Date();
        const subscription = await db.$transaction(async (transaction) => {
          await transaction.gymSubscription.updateMany({
            where: { gymId: input.gymId, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "GRACE_PERIOD", "PENDING"] } },
            data: { status: "CANCELLED", cancelledAt: now },
          });
          const created = await transaction.gymSubscription.create({
            data: {
              gymId: input.gymId,
              planId: plan.id,
              status: plan.trialDays > 0 ? "TRIAL" : "PENDING",
              billingCycle: plan.billingCycle,
              amountMinor: plan.promotionalAmountMinor ?? plan.amountMinor,
              currency: plan.currency,
              trialEndsAt: plan.trialDays > 0 ? addDays(now, plan.trialDays) : null,
              currentPeriodStart: now,
              currentPeriodEnd: addDays(now, plan.durationDays),
            },
          });
          await transaction.subscriptionHistory.create({
            data: {
              billingLevel: "PLATFORM_GYM",
              gymSubscriptionId: created.id,
              actorId: principal.id,
              eventType: "SUBSCRIPTION_CREATED",
              fromStatus: null,
              toStatus: created.status,
              reason: "Assigned by platform administrator",
            },
          });
          await transaction.auditLog.create({
            data: {
              actorId: principal.id,
              action: "gym_subscription.assigned",
              entityType: "GymSubscription",
              entityId: created.id,
            },
          });
          return created;
        });
        return NextResponse.json({ subscription }, { status: 201 });
      }

      const existing = await db.gymSubscription.findUnique({
        where: { id: input.subscriptionId },
        include: { plan: true },
      });
      if (!existing) throw new ApiError("Gym subscription not found.", 404);

      if (input.action === "extend") {
        const end = existing.currentPeriodEnd ?? new Date();
        const updated = await db.gymSubscription.update({
          where: { id: existing.id },
          data: {
            currentPeriodEnd: addDays(end, input.days ?? 30),
            status: existing.status === "EXPIRED" ? "ACTIVE" : existing.status,
            graceEndsAt: null,
          },
        });
        await db.subscriptionHistory.create({
          data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: existing.id, actorId: principal.id, eventType: "SUBSCRIPTION_EXTENDED", fromStatus: existing.status, toStatus: updated.status, reason: `Extended by ${input.days ?? 30} days` },
        });
        return NextResponse.json({ subscription: updated });
      }

      if (input.action === "suspend" || input.action === "cancel") {
        const now = new Date();
        const status = input.action === "suspend" ? "SUSPENDED" : "CANCELLED";
        const updated = await db.gymSubscription.update({
          where: { id: existing.id },
          data: input.action === "suspend"
            ? { status, suspendedAt: now }
            : { status, cancelledAt: now, cancelAt: now },
        });
        await db.subscriptionHistory.create({
          data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: existing.id, actorId: principal.id, eventType: input.action === "suspend" ? "SUBSCRIPTION_SUSPENDED" : "SUBSCRIPTION_CANCELLED", fromStatus: existing.status, toStatus: status },
        });
        await db.auditLog.create({
          data: { actorId: principal.id, action: `gym_subscription.${input.action}`, entityType: "GymSubscription", entityId: existing.id },
        });
        return NextResponse.json({ subscription: updated });
      }

      if (input.action === "reactivate") {
        const updated = await db.gymSubscription.update({
          where: { id: existing.id },
          data: { status: "ACTIVE", suspendedAt: null, graceEndsAt: null },
        });
        await db.subscriptionHistory.create({
          data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: existing.id, actorId: principal.id, eventType: "SUBSCRIPTION_REACTIVATED", fromStatus: existing.status, toStatus: "ACTIVE" },
        });
        return NextResponse.json({ subscription: updated });
      }

      if (input.action === "upgrade" || input.action === "downgrade") {
        if (!input.planId) throw new ApiError("A plan is required.", 400);
        const plan = await db.platformSubscriptionPlan.findFirst({
          where: { id: input.planId, active: true },
        });
        if (!plan) throw new ApiError("Active subscription plan not found.", 404);
        const updated = await db.gymSubscription.update({
          where: { id: existing.id },
          data: {
            planId: plan.id,
            billingCycle: plan.billingCycle,
            amountMinor: plan.promotionalAmountMinor ?? plan.amountMinor,
            currency: plan.currency,
          },
        });
        await db.subscriptionHistory.create({
          data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: existing.id, actorId: principal.id, eventType: input.action === "upgrade" ? "SUBSCRIPTION_UPGRADED" : "SUBSCRIPTION_DOWNGRADED", fromStatus: existing.status, toStatus: updated.status },
        });
        return NextResponse.json({ subscription: updated });
      }
    }

    const input = planSchema.parse(body);
    const plan = await db.$transaction(async (transaction) => {
      const created = await transaction.platformSubscriptionPlan.create({
        data: {
          name: input.name,
          description: input.description,
          billingCycle: input.billingCycle,
          durationDays: input.durationDays,
          amountMinor: input.amountMinor,
          currency: input.currency,
          trialDays: input.trialDays,
          gracePeriodDays: input.gracePeriodDays,
          clientLimit: input.clientLimit,
          active: input.active ?? true,
          promotionalAmountMinor: input.promotionalAmountMinor,
          promotionStartsAt: input.promotionStartsAt,
          promotionEndsAt: input.promotionEndsAt,
        },
      });
      for (const entitlement of input.entitlements ?? []) {
        await transaction.subscriptionFeature.upsert({
          where: { code: entitlement.featureCode },
          update: { active: true },
          create: { code: entitlement.featureCode, name: entitlement.featureCode },
        });
        await transaction.platformPlanEntitlement.create({
          data: {
            planId: created.id,
            featureCode: entitlement.featureCode,
            enabled: entitlement.enabled,
            limitValue: entitlement.limitValue,
          },
        });
      }
      await transaction.auditLog.create({
        data: { actorId: principal.id, action: "platform_subscription_plan.created", entityType: "PlatformSubscriptionPlan", entityId: created.id },
      });
      return created;
    });
    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getSubscriptions);
export const POST = withDatabaseRoute(createSubscriptionResource);
