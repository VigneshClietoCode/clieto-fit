import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { hasDuplicatePaymentReference } from "@/lib/payment-history";
import { localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import {
  addDays,
  calculateGymMembershipCharge,
  generateInvoiceNumber,
} from "@/lib/subscriptions";

const offlinePaymentSchema = z.object({
  memberId: z.string().cuid(),
  clientSubscriptionId: z.string().cuid().optional(),
  amountMinor: z.number().int().positive().max(100_000_000),
  taxMinor: z.number().int().nonnegative().max(100_000_000).default(0),
  paymentMethod: z.enum(["UPI", "CASH", "CARD", "NET_BANKING", "WALLET", "BANK_TRANSFER"]),
  reference: z.string().trim().min(1).max(200),
});

async function getPayments() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const payments = await db.paymentTransaction.findMany({
      where: { billingLevel: "GYM_CLIENT", gymId: principal.gymId },
      include: {
        member: { select: { id: true, name: true, email: true } },
        clientSubscription: { include: { plan: { select: { id: true, name: true } } } },
        invoices: true,
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });
    return NextResponse.json({ payments });
  } catch (error) {
    return handleApiError(error);
  }
}

async function recordOfflinePayment(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const input = offlinePaymentSchema.parse(await readJson(request));
    const member = await db.user.findFirst({
      where: { id: input.memberId, gymId: principal.gymId, role: "USER", status: "ACTIVE" },
    });
    if (!member) throw new ApiError("Member not found in this gym.", 404);
    const subscription = input.clientSubscriptionId
      ? await db.clientSubscription.findFirst({
        where: { id: input.clientSubscriptionId, gymId: principal.gymId, memberId: member.id },
        include: { plan: true },
      })
      : null;
    if (input.clientSubscriptionId && !subscription) {
      throw new ApiError("Client subscription not found.", 404);
    }
    if (subscription) {
      if (["CANCELLED", "SUSPENDED"].includes(subscription.status)) {
        throw new ApiError("Payments cannot be recorded for a cancelled or suspended membership.", 400);
      }
      const charge = calculateGymMembershipCharge(
        subscription.plan.promotionalAmountMinor ?? subscription.plan.amountMinor,
        subscription.plan.joiningFeeMinor,
        subscription.plan.taxPercentMinor,
        0,
        subscription.plan.personalTrainingIncluded ? subscription.plan.personalTrainingFeeMinor : 0,
      );
      if (input.amountMinor !== charge.subtotalMinor || input.taxMinor !== charge.taxMinor) {
        throw new ApiError("Payment must match the assigned plan price, joining fee, Personal Training charges, and tax.", 400);
      }
    }
    const now = new Date();
    const billingMonth = localDateForTimeZone(
      now,
      principal.gymTimezone ?? DEFAULT_TIME_ZONE,
    ).slice(0, 7);
    const result = await db.$transaction(async (transaction) => {
      const lockedMembers = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${member.id}
          AND "gymId" = ${principal.gymId}
          AND "role" = 'USER'
          AND "status" = 'ACTIVE'
        FOR UPDATE
      `;
      if (!lockedMembers.length) throw new ApiError("Member not found in this gym.", 404);

      const priorReferences = await transaction.paymentTransaction.findMany({
        where: {
          billingLevel: "GYM_CLIENT",
          gymId: principal.gymId!,
          memberId: member.id,
          billingMonth,
          status: "PAID",
        },
        select: { offlineReference: true },
      });
      if (hasDuplicatePaymentReference(
        input.reference,
        priorReferences.map((payment) => payment.offlineReference),
      )) {
        throw new ApiError(
          "This transaction/reference ID has already been recorded for this member and billing month.",
          409,
        );
      }

      if (subscription) {
        const samePlanSubscriptions = await transaction.clientSubscription.findMany({
          where: {
            gymId: principal.gymId!,
            memberId: member.id,
            planId: subscription.planId,
          },
          select: { id: true },
        });
        const priorPayments = await transaction.paymentTransaction.findMany({
          where: {
            billingLevel: "GYM_CLIENT",
            gymId: principal.gymId!,
            memberId: member.id,
            clientSubscriptionId: { in: samePlanSubscriptions.map((item) => item.id) },
            billingMonth,
            status: { in: ["PAID", "REFUNDED"] },
          },
          select: { amountMinor: true, taxMinor: true, refundedAmountMinor: true, status: true },
        });
        const previouslyPaid = priorPayments.reduce(
          (total, payment) => total + (
            payment.status === "PAID"
              ? Math.max(0, payment.amountMinor + payment.taxMinor - payment.refundedAmountMinor)
              : 0
          ),
          0,
        );
        if (previouslyPaid > 0) {
          throw new ApiError(
            "A payment is already recorded for this membership and billing month. Use the Payments page to record any remaining balance.",
            409,
          );
        }
      }

      const payment = await transaction.paymentTransaction.create({
        data: {
          billingLevel: "GYM_CLIENT",
          gymId: principal.gymId!,
          memberId: member.id,
          clientSubscriptionId: subscription?.id,
          billingMonth,
          amountMinor: input.amountMinor,
          taxMinor: input.taxMinor,
          expectedAmountMinor: subscription?.expectedAmountMinor ?? null,
          paymentType: "FULL",
          currency: subscription?.plan.currency ?? "INR",
          status: "PAID",
          paymentMethod: input.paymentMethod,
          offlineReference: input.reference,
          confirmedAt: now,
        },
      });
      await transaction.invoice.create({
        data: {
          transactionId: payment.id,
          invoiceNumber: generateInvoiceNumber(),
          billingLevel: "GYM_CLIENT",
          amountMinor: input.amountMinor,
          taxMinor: input.taxMinor,
          currency: subscription?.plan.currency ?? "INR",
        },
      });
      if (subscription && subscription.status !== "ACTIVE") {
        const startAt = subscription.status === "PENDING" || subscription.status === "TRIAL"
          ? now
          : subscription.endAt && subscription.endAt > now
            ? subscription.endAt
            : now;
        const endAt = addDays(startAt, subscription.plan.durationDays);
        await transaction.clientSubscription.update({
          where: { id: subscription.id },
          data: {
            status: "ACTIVE",
            startAt,
            endAt,
            graceEndsAt: subscription.plan.gracePeriodDays > 0
              ? addDays(endAt, subscription.plan.gracePeriodDays)
              : null,
            suspendedAt: null,
            cancelledAt: null,
            cancelAt: null,
          },
        });
        await transaction.subscriptionHistory.create({
          data: {
            billingLevel: "GYM_CLIENT",
            clientSubscriptionId: subscription.id,
            actorId: principal.id,
            eventType: "PAYMENT_CONFIRMED",
            fromStatus: subscription.status,
            toStatus: "ACTIVE",
          },
        });
      }
      await transaction.auditLog.create({
        data: { actorId: principal.id, action: "gym_offline_payment.recorded", entityType: "PaymentTransaction", entityId: payment.id },
      });
      return payment;
    });
    return NextResponse.json({ payment: result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getPayments);
export const POST = withDatabaseRoute(recordOfflinePayment);
