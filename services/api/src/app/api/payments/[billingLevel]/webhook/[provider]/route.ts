import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { addDays } from "@/lib/subscriptions";

type RouteContext = { params: Promise<{ billingLevel: string; provider: string }> };

function webhookSecret(level: string): string {
  const secret = level === "platform-gym"
    ? process.env.PLATFORM_PAYMENT_WEBHOOK_SECRET
    : process.env.GYM_PAYMENT_WEBHOOK_SECRET;
  if (!secret) throw new ApiError("Payment webhook configuration is missing.", 503);
  return secret;
}

async function paymentWebhook(request: Request, context: RouteContext) {
  try {
    const { billingLevel, provider } = await context.params;
    if (!["platform-gym", "gym-client"].includes(billingLevel)) {
      throw new ApiError("Invalid billing level.", 404);
    }
    const body = await readJson(request);
    if (typeof body !== "object" || body === null) {
      throw new ApiError("Webhook body must be a JSON object.", 400);
    }
    const raw = JSON.stringify(body);
    const signature = request.headers.get("x-webhook-signature") ?? "";
    const expected = createHmac("sha256", webhookSecret(billingLevel)).update(raw).digest("hex");
    const valid = signature.length === expected.length &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (!valid) throw new ApiError("Invalid payment webhook signature.", 401);

    const payload = body as Record<string, unknown>;
    const eventId = typeof payload.eventId === "string" ? payload.eventId : null;
    const merchantReference = typeof payload.merchantReference === "string" ? payload.merchantReference : null;
    const gatewayTransactionId = typeof payload.gatewayTransactionId === "string" ? payload.gatewayTransactionId : null;
    const eventType = typeof payload.eventType === "string" ? payload.eventType : "PAYMENT_UPDATE";
    if (!eventId) throw new ApiError("Webhook eventId is required.", 400);

    await db.$transaction(async (transaction) => {
      const existingEvent = await transaction.paymentGatewayEvent.findUnique({
        where: { provider_providerEventId: { provider, providerEventId: eventId } },
      });
      if (existingEvent) return;

      const level = billingLevel === "platform-gym" ? "PLATFORM_GYM" : "GYM_CLIENT";
      const payment = await transaction.paymentTransaction.findFirst({
        where: {
          billingLevel: level,
          OR: [
            ...(merchantReference ? [{ merchantReference }] : []),
            ...(gatewayTransactionId ? [{ gatewayTransactionId }] : []),
          ],
        },
        include: { gymSubscription: true, clientSubscription: true },
      });

      const event = await transaction.paymentGatewayEvent.create({
        data: {
          provider,
          providerEventId: eventId,
          eventType,
          signatureValid: true,
          payloadDigest: createHash("sha256").update(raw).digest("hex"),
          transactionId: payment?.id,
          processingStatus: "PROCESSING",
        },
      });

      if (payment && eventType.includes("PAID") || payment && eventType === "PAYMENT_CONFIRMED") {
        const now = new Date();
        await transaction.paymentTransaction.update({
          where: { id: payment.id },
          data: {
            status: "PAID",
            gatewayTransactionId: gatewayTransactionId ?? payment.gatewayTransactionId,
            gatewayProvider: provider,
            confirmedAt: now,
          },
        });
        if (payment.gymSubscription) {
          const subscription = payment.gymSubscription;
          await transaction.gymSubscription.update({
            where: { id: subscription.id },
            data: { status: "ACTIVE", suspendedAt: null, graceEndsAt: null },
          });
          await transaction.subscriptionHistory.create({
            data: { billingLevel: "PLATFORM_GYM", gymSubscriptionId: subscription.id, eventType: "PAYMENT_CONFIRMED", fromStatus: subscription.status, toStatus: "ACTIVE" },
          });
        }
        if (payment.clientSubscription) {
          const subscription = payment.clientSubscription;
          const plan = await transaction.gymMembershipPlan.findUnique({ where: { id: subscription.planId } });
          const endAt = addDays(now, plan?.durationDays ?? 30);
          await transaction.clientSubscription.update({
            where: { id: subscription.id },
            data: { status: "ACTIVE", startAt: now, endAt, graceEndsAt: plan?.gracePeriodDays ? addDays(endAt, plan.gracePeriodDays) : null },
          });
          await transaction.subscriptionHistory.create({
            data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: subscription.id, eventType: "PAYMENT_CONFIRMED", fromStatus: subscription.status, toStatus: "ACTIVE" },
          });
        }
      }

      await transaction.paymentGatewayEvent.update({
        where: { id: event.id },
        data: { processingStatus: "PROCESSED", processedAt: new Date() },
      });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(paymentWebhook);
