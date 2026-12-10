import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { generateInvoiceNumber } from "@/lib/subscriptions";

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
    if (input.clientSubscriptionId) {
      const subscription = await db.clientSubscription.findFirst({
        where: { id: input.clientSubscriptionId, gymId: principal.gymId, memberId: member.id },
      });
      if (!subscription) throw new ApiError("Client subscription not found.", 404);
    }
    const result = await db.$transaction(async (transaction) => {
      const payment = await transaction.paymentTransaction.create({
        data: {
          billingLevel: "GYM_CLIENT",
          gymId: principal.gymId!,
          memberId: member.id,
          clientSubscriptionId: input.clientSubscriptionId,
          amountMinor: input.amountMinor,
          taxMinor: input.taxMinor,
          currency: "INR",
          status: "PAID",
          paymentMethod: input.paymentMethod,
          offlineReference: input.reference,
          confirmedAt: new Date(),
        },
      });
      await transaction.invoice.create({
        data: {
          transactionId: payment.id,
          invoiceNumber: generateInvoiceNumber(),
          billingLevel: "GYM_CLIENT",
          amountMinor: input.amountMinor,
          taxMinor: input.taxMinor,
          currency: "INR",
        },
      });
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
