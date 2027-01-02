import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";

export type SubscriptionLevel = "PLATFORM_GYM" | "GYM_CLIENT";

export const SUBSCRIPTION_STATUSES = [
  "TRIAL",
  "PENDING",
  "ACTIVE",
  "PAST_DUE",
  "GRACE_PERIOD",
  "EXPIRED",
  "CANCELLED",
  "SUSPENDED",
] as const;

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function subscriptionExpiryDate(
  status: string,
  dates: {
    periodEnd: Date | null;
    trialEndsAt: Date | null;
    graceEndsAt: Date | null;
    cancelAt: Date | null;
  },
): Date | null {
  if (status === "TRIAL" || (status === "PENDING" && dates.trialEndsAt)) {
    return dates.trialEndsAt ?? dates.periodEnd;
  }
  if (status === "GRACE_PERIOD") return dates.graceEndsAt ?? dates.periodEnd;
  if (status === "EXPIRED") {
    return dates.graceEndsAt ?? dates.periodEnd ?? dates.trialEndsAt;
  }
  if (status === "CANCELLED") {
    return dates.cancelAt ?? dates.periodEnd ?? dates.graceEndsAt ?? dates.trialEndsAt;
  }
  return dates.periodEnd ?? dates.trialEndsAt ?? dates.graceEndsAt ?? dates.cancelAt;
}

type SubscriptionAccessDates = {
  status?: string;
  endAt?: Date | null;
  trialEndsAt?: Date | null;
  graceEndsAt?: Date | null;
  cancelAt?: Date | null;
};

export function hasCurrentSubscriptionAccess(
  subscription: SubscriptionAccessDates & { status: string },
  now = new Date(),
): boolean {
  if (!["ACTIVE", "TRIAL", "GRACE_PERIOD"].includes(subscription.status)) {
    return false;
  }
  const expiresAt = subscriptionExpiryDate(subscription.status, {
    periodEnd: subscription.endAt ?? null,
    trialEndsAt: subscription.trialEndsAt ?? null,
    graceEndsAt: subscription.graceEndsAt ?? null,
    cancelAt: subscription.cancelAt ?? null,
  });
  return !expiresAt || expiresAt > now;
}

export function calculateGymMembershipCharge(
  membershipPriceMinor: number,
  joiningFeeMinor: number,
  taxPercentMinor: number,
  discountMinor = 0,
  personalTrainingFeeMinor = 0,
): { subtotalMinor: number; taxMinor: number; amountMinor: number } {
  const subtotalMinor = Math.max(0, membershipPriceMinor - discountMinor)
    + joiningFeeMinor
    + personalTrainingFeeMinor;
  const taxMinor = Math.round(subtotalMinor * taxPercentMinor / 100000);
  return { subtotalMinor, taxMinor, amountMinor: subtotalMinor + taxMinor };
}

export function clientSubscriptionStatusForAssignment(
  hasOfflinePayment: boolean,
  trialDays: number,
): "ACTIVE" | "TRIAL" | "PENDING" {
  if (hasOfflinePayment) return "ACTIVE";
  return trialDays > 0 ? "TRIAL" : "PENDING";
}

export function latestSubscriptionPerMember<
  T extends { memberId: string } & SubscriptionAccessDates,
>(
  newestFirst: readonly T[],
  now = new Date(),
): T[] {
  const selectedByMember = new Map<string, T>();
  for (const subscription of newestFirst) {
    const selected = selectedByMember.get(subscription.memberId);
    if (
      !selected ||
      (selected.status === "PENDING" &&
        subscription.status !== undefined &&
        hasCurrentSubscriptionAccess({ ...subscription, status: subscription.status }, now))
    ) {
      selectedByMember.set(subscription.memberId, subscription);
    }
  }
  return Array.from(selectedByMember.values());
}

export type PaymentType = "FULL" | "PARTIAL";

export type PaymentInstallmentResult =
  | { valid: true; paidAmountMinor: number; pendingBalanceMinor: number }
  | { valid: false; reason: string };

export function calculatePaymentInstallment(
  totalAmountMinor: number,
  previouslyPaidMinor: number,
  receivedMinor: number,
  paymentType: PaymentType,
): PaymentInstallmentResult {
  const pendingBeforeMinor = Math.max(0, totalAmountMinor - previouslyPaidMinor);
  if (pendingBeforeMinor === 0) {
    return { valid: false, reason: "No balance is due for this member." };
  }
  if (receivedMinor <= 0) {
    return { valid: false, reason: "Enter an amount greater than zero." };
  }
  if (receivedMinor > pendingBeforeMinor) {
    return { valid: false, reason: "Payment cannot exceed the pending balance." };
  }
  if (paymentType === "FULL" && receivedMinor !== pendingBeforeMinor) {
    return { valid: false, reason: "A full payment must cover the pending balance." };
  }
  if (paymentType === "PARTIAL" && receivedMinor === pendingBeforeMinor) {
    return { valid: false, reason: "Choose Full Payment when paying the remaining balance." };
  }
  return {
    valid: true,
    paidAmountMinor: previouslyPaidMinor + receivedMinor,
    pendingBalanceMinor: pendingBeforeMinor - receivedMinor,
  };
}

export async function requireGymActivePlatformSubscription(gymId: string): Promise<void> {
  const subscription = await db.gymSubscription.findFirst({
    where: {
      gymId,
      status: { in: ["TRIAL", "ACTIVE", "GRACE_PERIOD"] },
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!subscription) {
    throw new ApiError("An active gym platform subscription is required.", 402);
  }
  if (
    (subscription.status === "TRIAL" && subscription.trialEndsAt && subscription.trialEndsAt < new Date()) ||
    (subscription.status === "ACTIVE" && subscription.currentPeriodEnd && subscription.currentPeriodEnd < new Date()) ||
    (subscription.status === "GRACE_PERIOD" && subscription.graceEndsAt && subscription.graceEndsAt < new Date())
  ) {
    throw new ApiError("The gym platform subscription is expired.", 402);
  }
}

export async function requirePlatformFeature(
  gymId: string,
  featureCode: string,
): Promise<{ enabled: boolean; limitValue: number | null }> {
  const subscription = await db.gymSubscription.findFirst({
    where: { gymId, status: { in: ["TRIAL", "ACTIVE", "GRACE_PERIOD"] } },
    include: {
      plan: {
        include: { entitlements: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!subscription) {
    throw new ApiError("An active gym platform subscription is required.", 402);
  }
  const now = new Date();
  if (
    (subscription.status === "TRIAL" && subscription.trialEndsAt && subscription.trialEndsAt < now) ||
    (subscription.status === "ACTIVE" && subscription.currentPeriodEnd && subscription.currentPeriodEnd < now) ||
    (subscription.status === "GRACE_PERIOD" && subscription.graceEndsAt && subscription.graceEndsAt < now)
  ) {
    throw new ApiError("The gym platform subscription is expired.", 402);
  }
  const entitlement = subscription.plan.entitlements.find(
    (item) => item.featureCode === featureCode,
  );
  if (!entitlement?.enabled) {
    throw new ApiError("This feature is not included in the gym's subscription plan.", 403);
  }
  return { enabled: true, limitValue: entitlement.limitValue };
}

export function generateInvoiceNumber(): string {
  const date = new Date();
  const stamp = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `CF-${stamp}-${random}`;
}
