import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { calculateGymMembershipCharge, generateInvoiceNumber } from "@/lib/subscriptions";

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
      orderBy: { createdAt: "desc" },
    });
    const payments = await db.paymentTransaction.findMany({
      where: { billingLevel: "GYM_CLIENT", gymId: principal.gymId, memberId: principal.id },
      include: { invoices: true },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ subscriptions, payments });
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
    );
    const now = new Date();
    const result = await db.$transaction(async (transaction) => {
      const subscription = await transaction.clientSubscription.create({
        data: {
          gymId: principal.gymId!,
          memberId: principal.id,
          planId: plan.id,
          status: "PENDING",
          startAt: now,
        },
      });
      const payment = await transaction.paymentTransaction.create({
        data: {
          billingLevel: "GYM_CLIENT",
          gymId: principal.gymId!,
          memberId: principal.id,
          clientSubscriptionId: subscription.id,
          amountMinor: charge.subtotalMinor,
          taxMinor: charge.taxMinor,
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
          eventType: "SUBSCRIPTION_CREATED",
          toStatus: "PENDING",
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
      return { subscription, payment };
    });
    return NextResponse.json({
      subscription: result.subscription,
      payment: result.payment,
      checkout: {
        invoiceNumber: generateInvoiceNumber(),
        subtotalMinor: charge.subtotalMinor,
        taxMinor: charge.taxMinor,
        amountMinor: charge.amountMinor,
        currency: plan.currency,
        configuredProvider: process.env.GYM_PAYMENT_PROVIDER ?? null,
      },
    }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getMemberSubscriptions);
export const POST = withDatabaseRoute(initiateCheckout);
