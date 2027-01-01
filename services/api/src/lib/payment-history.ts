type PaymentMember = {
  id: string;
  name: string;
  memberCode?: string | null;
  email?: string | null;
  phone?: string | null;
};

type FeePayment = {
  id: string;
  memberId: string;
  billingMonth: string;
  amountCents: number;
  expectedCents: number;
  status: string;
  paymentMethod: string | null;
  transactionRef: string | null;
  dueAt: Date | null;
  recordedAt: Date;
  currency?: string;
  member?: PaymentMember | null;
  fee?: { id: string; name: string } | null;
};

type PaymentTransaction = {
  id: string;
  memberId: string | null;
  clientSubscriptionId: string | null;
  billingMonth: string | null;
  amountMinor: number;
  taxMinor: number;
  expectedAmountMinor: number | null;
  paymentType: string | null;
  status: string;
  paymentMethod: string | null;
  offlineReference: string | null;
  refundedAmountMinor: number;
  currency: string;
  confirmedAt: Date | null;
  createdAt: Date;
  member?: PaymentMember | null;
  clientSubscription?: {
    expectedAmountMinor: number;
    plan: { id: string; name: string };
  } | null;
};

export function hasDuplicatePaymentReference(
  reference: string | null | undefined,
  existingReferences: readonly (string | null | undefined)[],
): boolean {
  const normalizedReference = reference?.trim().toLowerCase();
  return Boolean(
    normalizedReference &&
      existingReferences.some(
        (existing) => existing?.trim().toLowerCase() === normalizedReference,
      ),
  );
}

export type PaymentHistoryRecord = {
  id: string;
  memberId: string | null;
  clientSubscriptionId: string | null;
  member?: PaymentMember | null;
  billingMonth: string;
  amountCents: number;
  expectedCents: number;
  pendingBalanceCents: number;
  paymentType: "FULL" | "PARTIAL";
  status: string;
  paymentMethod: string | null;
  transactionRef: string | null;
  dueAt: Date | null;
  recordedAt: Date;
  currency: string;
  fee?: { id: string; name: string } | null;
  clientSubscription?: PaymentTransaction["clientSubscription"];
};

function monthlyGroupKey(memberId: string, billingMonth: string): string {
  return `${memberId}:${billingMonth}`;
}

export function buildPaymentHistory(
  feePayments: readonly FeePayment[],
  transactions: readonly PaymentTransaction[],
): PaymentHistoryRecord[] {
  const feePaymentsByMonth = new Map(
    feePayments.map((payment) => [
      monthlyGroupKey(payment.memberId, payment.billingMonth),
      payment,
    ]),
  );
  const transactionGroups = new Map<string, PaymentTransaction[]>();

  for (const transaction of transactions) {
    const key = transaction.clientSubscriptionId
      ? `subscription:${transaction.clientSubscriptionId}:${transaction.billingMonth ?? "legacy"}`
      : transaction.memberId && transaction.billingMonth
        ? `monthly:${monthlyGroupKey(transaction.memberId, transaction.billingMonth)}`
        : `transaction:${transaction.id}`;
    const group = transactionGroups.get(key) ?? [];
    group.push(transaction);
    transactionGroups.set(key, group);
  }

  const records: PaymentHistoryRecord[] = [];
  for (const group of transactionGroups.values()) {
    group.sort((left, right) =>
      (left.confirmedAt ?? left.createdAt).getTime() -
      (right.confirmedAt ?? right.createdAt).getTime(),
    );
    const first = group[0];
    const latest = group[group.length - 1];
    const feePayment = first.clientSubscriptionId || !first.memberId || !first.billingMonth
      ? undefined
      : feePaymentsByMonth.get(monthlyGroupKey(first.memberId, first.billingMonth));
    const transactionTotal = group.reduce(
      (total, transaction) => total + transaction.amountMinor + transaction.taxMinor,
      0,
    );
    const legacyOpeningAmount = feePayment
      ? Math.max(0, feePayment.amountCents - transactionTotal)
      : 0;
    const expectedAmount =
      (latest.clientSubscriptionId ? latest.expectedAmountMinor : null) ??
      feePayment?.expectedCents ??
      latest.clientSubscription?.expectedAmountMinor ??
      latest.expectedAmountMinor ??
      transactionTotal;
    let paidBefore = legacyOpeningAmount;

    if (feePayment && legacyOpeningAmount > 0) {
      records.push({
        id: feePayment.id,
        memberId: feePayment.memberId,
        clientSubscriptionId: null,
        member: feePayment.member,
        billingMonth: feePayment.billingMonth,
        amountCents: legacyOpeningAmount,
        expectedCents: feePayment.expectedCents,
        pendingBalanceCents: Math.max(0, feePayment.expectedCents - legacyOpeningAmount),
        paymentType: legacyOpeningAmount >= feePayment.expectedCents ? "FULL" : "PARTIAL",
        status: legacyOpeningAmount >= feePayment.expectedCents ? "PAID" : "PARTIAL",
        paymentMethod: feePayment.paymentMethod,
        transactionRef: feePayment.transactionRef,
        dueAt: feePayment.dueAt,
        recordedAt: feePayment.recordedAt,
        currency: feePayment.currency ?? "INR",
        fee: feePayment.fee,
      });
    }

    for (const transaction of group) {
      const amountCents = transaction.amountMinor + transaction.taxMinor;
      const receivedCents = transaction.status === "PAID"
        ? Math.max(0, amountCents - transaction.refundedAmountMinor)
        : 0;
      const balanceBefore = Math.max(0, expectedAmount - paidBefore);
      paidBefore += receivedCents;
      const paymentType = transaction.paymentType === "FULL" ||
        transaction.paymentType === "PARTIAL"
        ? transaction.paymentType
        : receivedCents >= balanceBefore
          ? "FULL"
          : "PARTIAL";
      records.push({
        id: transaction.id,
        memberId: transaction.memberId,
        clientSubscriptionId: transaction.clientSubscriptionId,
        member: transaction.member ?? feePayment?.member,
        billingMonth: transaction.billingMonth ?? feePayment?.billingMonth ?? "",
        amountCents,
        expectedCents: expectedAmount,
        pendingBalanceCents: Math.max(0, expectedAmount - paidBefore),
        paymentType,
        status: transaction.status,
        paymentMethod: transaction.paymentMethod,
        transactionRef: transaction.offlineReference,
        dueAt: feePayment?.dueAt ?? null,
        recordedAt: transaction.confirmedAt ?? transaction.createdAt,
        currency: transaction.currency,
        fee: feePayment?.fee,
        clientSubscription: transaction.clientSubscription,
      });
    }

    if (feePayment && first.memberId && first.billingMonth) {
      feePaymentsByMonth.delete(monthlyGroupKey(first.memberId, first.billingMonth));
    }
  }

  for (const feePayment of feePaymentsByMonth.values()) {
    records.push({
      id: feePayment.id,
      memberId: feePayment.memberId,
      clientSubscriptionId: null,
      member: feePayment.member,
      billingMonth: feePayment.billingMonth,
      amountCents: feePayment.amountCents,
      expectedCents: feePayment.expectedCents,
      pendingBalanceCents: Math.max(0, feePayment.expectedCents - feePayment.amountCents),
      paymentType: feePayment.amountCents >= feePayment.expectedCents ? "FULL" : "PARTIAL",
      status: feePayment.status,
      paymentMethod: feePayment.paymentMethod,
      transactionRef: feePayment.transactionRef,
      dueAt: feePayment.dueAt,
      recordedAt: feePayment.recordedAt,
      currency: feePayment.currency ?? "INR",
      fee: feePayment.fee,
    });
  }

  return records.sort((left, right) => right.recordedAt.getTime() - left.recordedAt.getTime());
}
