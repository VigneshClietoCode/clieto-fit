import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import {
  calculateGymMembershipCharge,
  generateInvoiceNumber,
  hasCurrentSubscriptionAccess,
  latestSubscriptionPerMember,
} from "@/lib/subscriptions";

const checkoutSchema = z.object({
  planId: z.string().cuid(),
  discountCode: z.string().trim().max(100).nullable().optional(),
});

async function getMemberSubscriptions(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const url = new URL(request.url);
    if (url.searchParams.get("discovery") === "true") {
      const plans = await db.gymMembershipPlan.findMany({
        where: { gymId: principal.gymId, active: true },
        orderBy: { amountMinor: "asc" },
      });
      return NextResponse.json({ plans });
    }
    const subscriptions = await db.clientSubscription.findMany({
      where: { gymId: principal.gymId, memberId: principal.id },
      include: { plan: true },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    });
    const currentSubscription = latestSubscriptionPerMember(subscriptions)[0] ?? null;
    const payments = await db.paymentTransaction.findMany({
      where: { billingLevel: "GYM_CLIENT", gymId: principal.gymId, memberId: principal.id },
      include: { invoices: true },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ subscriptions, currentSubscription, payments });
  } catch (error) {
    return handleApiError(error);
  }
}

async function initiateCheckout(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const input = checkoutSchema.parse(await readJson(request));
    const plan = await db.gymMembershipPlan.findFirst({
      where: { id: input.planId, gymId: principal.gymId, active: true },
    });
    if (!plan) throw new ApiError("Membership plan not found.", 404);

    const membershipPriceMinor = plan.promotionalAmountMinor ?? plan.amountMinor;
    let discountMinor = 0;
    if (input.discountCode) {
      const now = new Date();
      const offer = await db.discountOffer.findFirst({
        where: {
          gymId: principal.gymId,
          gymPlanId: plan.id,
          code: input.discountCode,
          active: true,
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
        },
      });
      if (!offer) throw new ApiError("Discount code is invalid or expired.", 400);
      if (offer.maxRedemptions !== null && offer.redemptions >= offer.maxRedemptions) {
        throw new ApiError("Discount code has reached its redemption limit.", 400);
      }
      discountMinor = offer.discountType === "FIXED"
        ? offer.discountValueMinor
        : Math.round(membershipPriceMinor * offer.discountValueMinor / 10000);
    }

    const charge = calculateGymMembershipCharge(
      membershipPriceMinor,
      plan.joiningFeeMinor,
      plan.taxPercentMinor,
      discountMinor,
      plan.personalTrainingIncluded ? plan.personalTrainingFeeMinor : 0,
    );
    const now = new Date();
    const result = await db.$transaction(async (transaction) => {
      const existingSubscriptions = await transaction.clientSubscription.findMany({
        where: {
          gymId: principal.gymId!,
          memberId: principal.id,
          planId: plan.id,
          status: { in: ["ACTIVE", "TRIAL", "GRACE_PERIOD"] },
        },
      });
      if (existingSubscriptions.some((subscription) => hasCurrentSubscriptionAccess(subscription, now))) {
        throw new ApiError("This membership plan is already active.", 409);
      }

      const existingPending = await transaction.clientSubscription.findFirst({
        where: {
          gymId: principal.gymId!,
          memberId: principal.id,
          planId: plan.id,
          status: "PENDING",
        },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      });
      const pendingPayment = existingPending
        ? await transaction.paymentTransaction.findFirst({
          where: {
            billingLevel: "GYM_CLIENT",
            gymId: principal.gymId!,
            memberId: principal.id,
            clientSubscriptionId: existingPending.id,
            status: "PENDING",
          },
          orderBy: { createdAt: "desc" },
        })
        : null;
      if (existingPending && pendingPayment) {
        return { subscription: existingPending, payment: pendingPayment, created: false };
      }

      const subscription = existingPending
        ? await transaction.clientSubscription.update({
          where: { id: existingPending.id },
          data: { expectedAmountMinor: charge.amountMinor },
        })
        : await transaction.clientSubscription.create({
          data: {
            gymId: principal.gymId!,
            memberId: principal.id,
            planId: plan.id,
            expectedAmountMinor: charge.amountMinor,
            status: "PENDING",
            startAt: now,
          },
        });
      if (!existingPending) {
        await transaction.subscriptionHistory.create({
          data: {
            billingLevel: "GYM_CLIENT",
            clientSubscriptionId: subscription.id,
            actorId: principal.id,
            eventType: "SUBSCRIPTION_CREATED",
            toStatus: "PENDING",
          },
        });
      }
      const payment = await transaction.paymentTransaction.create({
        data: {
          billingLevel: "GYM_CLIENT",
          gymId: principal.gymId!,
          memberId: principal.id,
          clientSubscriptionId: subscription.id,
          billingMonth: localDateForTimeZone(
            new Date(),
            principal.gymTimezone ?? DEFAULT_TIME_ZONE,
          ).slice(0, 7),
          amountMinor: charge.subtotalMinor,
          taxMinor: charge.taxMinor,
          expectedAmountMinor: charge.amountMinor,
          paymentType: "FULL",
          currency: plan.currency,
          status: "PENDING",
          merchantReference: `CF-${subscription.id}`,
        },
      });
      await transaction.subscriptionHistory.create({
        data: {
          billingLevel: "GYM_CLIENT",
          clientSubscriptionId: subscription.id,
          actorId: principal.id,
          eventType: "PAYMENT_INITIATED",
          fromStatus: "PENDING",
          toStatus: "PENDING",
        },
      });
      return { subscription, payment, created: true };
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({
      subscription: result.subscription,
      payment: result.payment,
      checkout: {
        invoiceNumber: generateInvoiceNumber(),
        subtotalMinor: result.payment.amountMinor,
        taxMinor: result.payment.taxMinor,
        amountMinor: result.payment.amountMinor + result.payment.taxMinor,
        currency: result.payment.currency,
        configuredProvider: process.env.GYM_PAYMENT_PROVIDER ?? null,
      },
    }, { status: result.created ? 201 : 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getMemberSubscriptions);
export const POST = withDatabaseRoute(initiateCheckout);
