import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { addDays } from "@/lib/subscriptions";

const confirmSchema = z.object({
  paymentId: z.string().cuid(),
  gatewayTransactionId: z.string().trim().min(1).max(300),
});

async function confirmPayment(request: Request) {
  try {
    const principal = await requirePrincipal();
    const input = confirmSchema.parse(await readJson(request));
    const payment = await db.paymentTransaction.findUnique({
      where: { id: input.paymentId },
      include: { gymSubscription: true, clientSubscription: true },
    });
    if (!payment) throw new ApiError("Payment transaction not found.", 404);

    if (payment.billingLevel === "PLATFORM_GYM") {
      if (principal.role !== "PLATFORM_ADMIN") throw new ApiError("Platform authorization is required.", 403);
    } else {
      if (principal.role !== "USER" || !payment.memberId || payment.memberId !== principal.id) {
        throw new ApiError("You do not own this payment transaction.", 403);
      }
    }

    const verifyUrl = payment.billingLevel === "PLATFORM_GYM"
      ? process.env.PLATFORM_PAYMENT_VERIFY_URL
      : process.env.GYM_PAYMENT_VERIFY_URL;
    if (!verifyUrl) throw new ApiError("Payment verification service is not configured.", 503);
    const verifySecret = payment.billingLevel === "PLATFORM_GYM"
      ? process.env.PLATFORM_PAYMENT_KEY_SECRET
      : process.env.GYM_PAYMENT_KEY_SECRET;
    if (!verifySecret) throw new ApiError("Payment verification credentials are missing.", 503);

    const verified = await fetch(verifyUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Payment-Verification-Key": verifySecret,
      },
      body: JSON.stringify({
        paymentId: payment.id,
        gatewayTransactionId: input.gatewayTransactionId,
        merchantReference: payment.merchantReference,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
      }),
      cache: "no-store",
    });
    if (!verified.ok) throw new ApiError("The payment gateway could not verify this payment.", 502);
    const result = await verified.json() as { status?: string; gatewayTransactionId?: string };
    if (result.status !== "PAID") throw new ApiError("Payment has not been verified as paid.", 409);

    await db.$transaction(async (transaction) => {
      await transaction.paymentTransaction.update({
        where: { id: payment.id },
        data: {
          status: "PAID",
          gatewayTransactionId: result.gatewayTransactionId ?? input.gatewayTransactionId,
          gatewayProvider: payment.billingLevel === "PLATFORM_GYM"
            ? process.env.PLATFORM_PAYMENT_PROVIDER ?? "CONFIGURED_PROVIDER"
            : process.env.GYM_PAYMENT_PROVIDER ?? "CONFIGURED_PROVIDER",
          confirmedAt: new Date(),
        },
      });
      if (payment.gymSubscription) {
        await transaction.gymSubscription.update({
          where: { id: payment.gymSubscription.id },
          data: { status: "ACTIVE", suspendedAt: null, graceEndsAt: null },
        });
        await transaction.subscriptionHistory.create({
          data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: payment.gymSubscription.id, eventType: "PAYMENT_CONFIRMED", fromStatus: payment.gymSubscription.status, toStatus: "ACTIVE" },
        });
      }
      if (payment.clientSubscription) {
        const plan = await transaction.gymMembershipPlan.findUnique({
          where: { id: payment.clientSubscription.planId },
        });
        const now = new Date();
        const endAt = addDays(now, plan?.durationDays ?? 30);
        await transaction.clientSubscription.update({
          where: { id: payment.clientSubscription.id },
          data: { status: "ACTIVE", startAt: now, endAt, graceEndsAt: plan?.gracePeriodDays ? addDays(endAt, plan.gracePeriodDays) : null },
        });
        await transaction.subscriptionHistory.create({
          data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: payment.clientSubscription.id, eventType: "PAYMENT_CONFIRMED", fromStatus: payment.clientSubscription.status, toStatus: "ACTIVE" },
        });
      }
    });
    return NextResponse.json({ paymentId: payment.id, status: "PAID" });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(confirmPayment);
