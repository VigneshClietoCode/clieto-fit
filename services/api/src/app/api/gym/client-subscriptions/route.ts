import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  addDays,
  calculateGymMembershipCharge,
  clientSubscriptionStatusForAssignment,
  generateInvoiceNumber,
} from "@/lib/subscriptions";

const createSchema = z.object({
  memberId: z.string().cuid(),
  planId: z.string().cuid(),
  startAt: z.coerce.date().optional(),
  autoRenew: z.boolean().default(false),
  offlinePayment: z.object({
    amountMinor: z.number().int().nonnegative().max(200_000_000),
    paymentMethod: z.enum(["UPI", "CASH", "CARD", "NET_BANKING", "WALLET", "BANK_TRANSFER"]),
    reference: z.string().trim().min(1).max(200),
  }).optional(),
});

async function listSubscriptions() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const subscriptions = await db.clientSubscription.findMany({
      where: { gymId: principal.gymId },
      include: {
        member: { select: { id: true, name: true, email: true } },
        plan: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 1000,
    });
    return NextResponse.json({ subscriptions });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createSubscription(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const input = createSchema.parse(await readJson(request));
    const [member, plan] = await Promise.all([
      db.user.findFirst({
        where: { id: input.memberId, gymId: principal.gymId, role: "USER", status: "ACTIVE" },
      }),
      db.gymMembershipPlan.findFirst({
        where: { id: input.planId, gymId: principal.gymId, active: true },
      }),
    ]);
    if (!member) throw new ApiError("Member not found in this gym.", 404);
    if (!plan) throw new ApiError("Active membership plan not found.", 404);

    const startAt = input.startAt ?? new Date();
    const endAt = addDays(startAt, plan.durationDays);
    const now = new Date();
    const membershipPriceMinor = plan.promotionalAmountMinor ?? plan.amountMinor;
    const charge = calculateGymMembershipCharge(
      membershipPriceMinor,
      plan.joiningFeeMinor,
      plan.taxPercentMinor,
    );
    if (input.offlinePayment && input.offlinePayment.amountMinor !== charge.subtotalMinor) {
      throw new ApiError(
        "Offline payment must match the membership price plus joining fee, before tax.",
        400,
      );
    }
    const subscription = await db.$transaction(async (transaction) => {
      await transaction.clientSubscription.updateMany({
        where: { gymId: principal.gymId!, memberId: member.id, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "GRACE_PERIOD", "PENDING"] } },
        data: { status: "CANCELLED", cancelledAt: now, cancelAt: now },
      });
      const created = await transaction.clientSubscription.create({
        data: {
          gymId: principal.gymId!,
          memberId: member.id,
          planId: plan.id,
          status: clientSubscriptionStatusForAssignment(
            Boolean(input.offlinePayment),
            plan.trialDays,
          ),
          startAt,
          endAt,
          trialEndsAt: plan.trialDays > 0 ? addDays(startAt, plan.trialDays) : null,
          graceEndsAt: plan.gracePeriodDays > 0 ? addDays(endAt, plan.gracePeriodDays) : null,
          autoRenew: input.autoRenew,
        },
      });
      await transaction.subscriptionHistory.create({
        data: { billingLevel: "GYM_CLIENT", clientSubscriptionId: created.id, actorId: principal.id, eventType: "SUBSCRIPTION_CREATED", fromStatus: null, toStatus: created.status },
      });
      if (input.offlinePayment) {
        const transactionRecord = await transaction.paymentTransaction.create({
          data: {
            billingLevel: "GYM_CLIENT",
            gymId: principal.gymId!,
            memberId: member.id,
            clientSubscriptionId: created.id,
            amountMinor: charge.subtotalMinor,
            taxMinor: charge.taxMinor,
            currency: plan.currency,
            status: "PAID",
            paymentMethod: input.offlinePayment.paymentMethod,
            offlineReference: input.offlinePayment.reference,
            confirmedAt: now,
          },
        });
        await transaction.invoice.create({
          data: {
            transactionId: transactionRecord.id,
            invoiceNumber: generateInvoiceNumber(),
            billingLevel: "GYM_CLIENT",
            amountMinor: charge.subtotalMinor,
            taxMinor: charge.taxMinor,
            currency: plan.currency,
          },
        });
      }
      await transaction.auditLog.create({
        data: { actorId: principal.id, action: "client_subscription.created", entityType: "ClientSubscription", entityId: created.id },
      });
      return created;
    });
    return NextResponse.json({ subscription }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(listSubscriptions);
export const POST = withDatabaseRoute(createSubscription);
