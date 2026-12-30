import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

function addMonths(month: string, offset: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthForDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

function monthBounds(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  return { start, end };
}

async function getRevenue(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);

    const requestedMonth = new URL(request.url).searchParams.get("month");
    const currentMonth = monthForDate(new Date());
    const selectedMonth = requestedMonth ? monthSchema.parse(requestedMonth) : currentMonth;
    const months = Array.from({ length: 12 }, (_, index) => addMonths(selectedMonth, index - 11));
    const firstMonth = months[0];
    const lastMonth = months[months.length - 1];
    const firstBounds = monthBounds(firstMonth);
    const lastBounds = monthBounds(lastMonth);

    const [legacyPayments, subscriptionPayments] = await Promise.all([
      db.payment.findMany({
        where: {
          gymId: principal.gymId,
          billingMonth: { gte: firstMonth, lte: lastMonth },
        },
        include: {
          member: { select: { id: true, name: true, email: true } },
          fee: { select: { id: true, name: true } },
        },
        orderBy: [{ billingMonth: "desc" }, { recordedAt: "desc" }],
        take: 5000,
      }),
      db.paymentTransaction.findMany({
        where: {
          gymId: principal.gymId,
          billingLevel: "GYM_CLIENT",
          confirmedAt: { gte: firstBounds.start, lt: lastBounds.end },
        },
        include: {
          member: { select: { id: true, name: true, email: true } },
          clientSubscription: { include: { plan: { select: { id: true, name: true } } } },
          invoices: { select: { invoiceNumber: true } },
        },
        orderBy: { confirmedAt: "desc" },
        take: 5000,
      }),
    ]);

    const monthly: Record<string, {
      month: string;
      memberFeeMinor: number;
      subscriptionMinor: number;
      refundsMinor: number;
      totalMinor: number;
    }> = Object.fromEntries(months.map((month) => [month, {
      month,
      memberFeeMinor: 0,
      subscriptionMinor: 0,
      refundsMinor: 0,
      totalMinor: 0,
    }]));

    for (const payment of legacyPayments) {
      if (!monthly[payment.billingMonth]) continue;
      if (payment.status === "REFUNDED") {
        monthly[payment.billingMonth].refundsMinor += payment.amountCents;
      } else if (payment.status === "PAID" || payment.status === "PARTIAL") {
        monthly[payment.billingMonth].memberFeeMinor += payment.amountCents;
      }
    }

    for (const payment of subscriptionPayments) {
      const confirmedAt = payment.confirmedAt;
      if (!confirmedAt) continue;
      const month = monthForDate(confirmedAt);
      if (!monthly[month]) continue;
      if (payment.status === "REFUNDED" || payment.refundedAmountMinor > 0) {
        monthly[month].refundsMinor += payment.refundedAmountMinor;
      }
      if (payment.status === "PAID") {
        monthly[month].subscriptionMinor += Math.max(0, payment.amountMinor - payment.refundedAmountMinor);
      }
    }

    const methodTotals: Record<string, number> = {};
    for (const payment of subscriptionPayments) {
      if (payment.status !== "PAID") continue;
      const month = payment.confirmedAt ? monthForDate(payment.confirmedAt) : "";
      if (month !== selectedMonth) continue;
      const method = payment.paymentMethod ?? "OTHER";
      methodTotals[method] = (methodTotals[method] ?? 0) + Math.max(0, payment.amountMinor - payment.refundedAmountMinor);
    }

    for (const month of Object.values(monthly)) {
      month.totalMinor = month.memberFeeMinor + month.subscriptionMinor - month.refundsMinor;
    }

    const selected = monthly[selectedMonth];
    const previous = monthly[addMonths(selectedMonth, -1)] ?? {
      month: addMonths(selectedMonth, -1),
      memberFeeMinor: 0,
      subscriptionMinor: 0,
      refundsMinor: 0,
      totalMinor: 0,
    };
    const growthPercent = previous.totalMinor > 0
      ? Math.round(((selected.totalMinor - previous.totalMinor) * 10000) / previous.totalMinor) / 100
      : selected.totalMinor > 0
        ? 100
        : 0;

    const selectedLegacy = legacyPayments.filter((payment) => payment.billingMonth === selectedMonth);
    const selectedSubscriptions = subscriptionPayments.filter((payment) =>
      payment.confirmedAt && monthForDate(payment.confirmedAt) === selectedMonth,
    );

    return NextResponse.json({
      month: selectedMonth,
      comparisonMonth: previous.month,
      summary: {
        totalMinor: selected.totalMinor,
        memberFeeMinor: selected.memberFeeMinor,
        subscriptionMinor: selected.subscriptionMinor,
        refundsMinor: selected.refundsMinor,
        growthPercent,
      },
      monthly: Object.values(monthly),
      paymentMethods: Object.entries(methodTotals)
        .map(([method, amountMinor]) => ({ method, amountMinor }))
        .sort((a, b) => b.amountMinor - a.amountMinor),
      transactions: [
        ...selectedLegacy.map((payment) => ({
          id: payment.id,
          date: payment.recordedAt,
          source: "MEMBER_FEE",
          memberName: payment.member.name,
          description: payment.fee?.name ?? "Membership fee",
          amountMinor: payment.status === "REFUNDED" ? -payment.amountCents : payment.amountCents,
          status: payment.status,
          paymentMethod: null,
          reference: null,
        })),
        ...selectedSubscriptions.map((payment) => ({
          id: payment.id,
          date: payment.confirmedAt,
          source: "MEMBERSHIP_PLAN",
          memberName: payment.member?.name ?? "Member",
          description: payment.clientSubscription?.plan?.name ?? "Membership plan",
          amountMinor: payment.status === "REFUNDED"
            ? -payment.refundedAmountMinor
            : Math.max(0, payment.amountMinor - payment.refundedAmountMinor),
          status: payment.status,
          paymentMethod: payment.paymentMethod,
          reference: payment.offlineReference ?? payment.gatewayTransactionId ?? payment.invoices[0]?.invoiceNumber ?? null,
        })),
      ].sort((a, b) => new Date(String(b.date)).getTime() - new Date(String(a.date)).getTime()),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getRevenue);
