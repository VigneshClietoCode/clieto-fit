import assert from "node:assert/strict";
import test from "node:test";
import { buildPaymentHistory, hasDuplicatePaymentReference } from "./payment-history";

const member = {
  id: "member-a",
  name: "Asha Member",
  memberCode: "GYM-M-001",
  email: "asha@example.com",
  phone: null,
};

function transaction(
  id: string,
  amountMinor: number,
  paymentType: "FULL" | "PARTIAL",
  confirmedAt: Date,
) {
  return {
    id,
    memberId: member.id,
    clientSubscriptionId: null,
    billingMonth: "2027-01",
    amountMinor,
    taxMinor: 0,
    expectedAmountMinor: 10000,
    paymentType,
    status: "PAID",
    paymentMethod: "CASH",
    offlineReference: `ref-${id}`,
    refundedAmountMinor: 0,
    currency: "INR",
    confirmedAt,
    createdAt: confirmedAt,
    member,
  };
}

test("payment references are compared case-insensitively and ignore empty values", () => {
  assert.equal(hasDuplicatePaymentReference("  UPI-123  ", ["upi-123"]), true);
  assert.equal(hasDuplicatePaymentReference("UPI-124", ["upi-123"]), false);
  assert.equal(hasDuplicatePaymentReference(" ", [null, ""]), false);
});

test("payment history lists each installment with the remaining balance after it", () => {
  const records = buildPaymentHistory([], [
    transaction("first", 4000, "PARTIAL", new Date("2027-01-01T10:00:00.000Z")),
    transaction("second", 6000, "FULL", new Date("2027-01-02T10:00:00.000Z")),
  ]);

  assert.deepEqual(
    records.map(({ id, amountCents, pendingBalanceCents, paymentType }) => ({
      id,
      amountCents,
      pendingBalanceCents,
      paymentType,
    })),
    [
      { id: "second", amountCents: 6000, pendingBalanceCents: 0, paymentType: "FULL" },
      { id: "first", amountCents: 4000, pendingBalanceCents: 6000, paymentType: "PARTIAL" },
    ],
  );
});

test("payment history preserves a legacy opening balance when adding installments", () => {
  const feePayment = {
    id: "legacy-summary",
    memberId: member.id,
    billingMonth: "2027-01",
    amountCents: 5500,
    expectedCents: 10000,
    status: "PARTIAL",
    paymentMethod: "CASH",
    transactionRef: null,
    dueAt: null,
    recordedAt: new Date("2027-01-02T10:00:00.000Z"),
    member,
  };
  const records = buildPaymentHistory(
    [feePayment],
    [transaction("new-installment", 3000, "PARTIAL", new Date("2027-01-02T10:00:00.000Z"))],
  );

  assert.equal(records.length, 2);
  assert.equal(records.find(({ id }) => id === "legacy-summary")?.amountCents, 2500);
  assert.equal(records.find(({ id }) => id === "legacy-summary")?.pendingBalanceCents, 7500);
  assert.equal(records.find(({ id }) => id === "new-installment")?.pendingBalanceCents, 4500);
});

test("payment history resets balances for a new subscription billing month", () => {
  const january = {
    ...transaction("january-payment", 10000, "FULL", new Date("2027-01-01T10:00:00.000Z")),
    clientSubscriptionId: "subscription-a",
    clientSubscription: {
      expectedAmountMinor: 10000,
      plan: { id: "plan-a", name: "Monthly plan" },
    },
  };
  const february = {
    ...transaction("february-payment", 10000, "FULL", new Date("2027-02-01T10:00:00.000Z")),
    clientSubscriptionId: "subscription-a",
    billingMonth: "2027-02",
    clientSubscription: {
      expectedAmountMinor: 10000,
      plan: { id: "plan-a", name: "Monthly plan" },
    },
  };
  const records = buildPaymentHistory([], [january, february]);

  assert.equal(records.length, 2);
  assert.equal(records.find(({ id }) => id === "january-payment")?.pendingBalanceCents, 0);
  assert.equal(records.find(({ id }) => id === "february-payment")?.pendingBalanceCents, 0);
});
