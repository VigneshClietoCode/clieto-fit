import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  calculateGymMembershipCharge,
  calculatePaymentInstallment,
  clientSubscriptionStatusForAssignment,
  hasCurrentSubscriptionAccess,
  latestSubscriptionPerMember,
  SUBSCRIPTION_STATUSES,
  subscriptionExpiryDate,
} from "./subscriptions";

test("addDays advances a UTC date without changing the date time", () => {
  const start = new Date("2026-12-10T10:05:36.360Z");
  assert.equal(addDays(start, 30).toISOString(), "2027-01-09T10:05:36.360Z");
  assert.equal(start.toISOString(), "2026-12-10T10:05:36.360Z");
});

test("subscription status set contains every lifecycle state", () => {
  for (const status of [
    "TRIAL",
    "PENDING",
    "ACTIVE",
    "PAST_DUE",
    "GRACE_PERIOD",
    "EXPIRED",
    "CANCELLED",
    "SUSPENDED",
  ] as const) {
    assert.ok(SUBSCRIPTION_STATUSES.includes(status));
  }
});

test("subscription expiry follows trial, period, and grace status", () => {
  const dates = {
    periodEnd: new Date("2027-03-01T00:00:00.000Z"),
    trialEndsAt: new Date("2027-01-15T00:00:00.000Z"),
    graceEndsAt: new Date("2027-03-08T00:00:00.000Z"),
    cancelAt: new Date("2027-02-20T00:00:00.000Z"),
  };

  assert.equal(subscriptionExpiryDate("TRIAL", dates), dates.trialEndsAt);
  assert.equal(subscriptionExpiryDate("PENDING", dates), dates.trialEndsAt);
  assert.equal(subscriptionExpiryDate("ACTIVE", dates), dates.periodEnd);
  assert.equal(subscriptionExpiryDate("GRACE_PERIOD", dates), dates.graceEndsAt);
  assert.equal(subscriptionExpiryDate("EXPIRED", dates), dates.graceEndsAt);
  assert.equal(subscriptionExpiryDate("CANCELLED", dates), dates.cancelAt);
  assert.equal(
    subscriptionExpiryDate("EXPIRED", { ...dates, graceEndsAt: null }),
    dates.periodEnd,
  );
  assert.equal(
    subscriptionExpiryDate("PENDING", { ...dates, trialEndsAt: null }),
    dates.periodEnd,
  );
});

test("gym membership discounts apply to membership price, not the joining fee", () => {
  assert.deepEqual(calculateGymMembershipCharge(10000, 2500, 5000, 2000), {
    subtotalMinor: 10500,
    taxMinor: 525,
    amountMinor: 11025,
  });
  assert.deepEqual(calculateGymMembershipCharge(10000, 2500, 0, 15000), {
    subtotalMinor: 2500,
    taxMinor: 0,
    amountMinor: 2500,
  });
});

test("gym membership charges include Personal Training fees in the subtotal and tax", () => {
  assert.deepEqual(calculateGymMembershipCharge(10000, 2500, 5000, 2000, 3000), {
    subtotalMinor: 13500,
    taxMinor: 675,
    amountMinor: 14175,
  });
});

test("client assignment is pending without payment unless the plan includes a trial", () => {
  assert.equal(clientSubscriptionStatusForAssignment(false, 0), "PENDING");
  assert.equal(clientSubscriptionStatusForAssignment(false, 14), "TRIAL");
  assert.equal(clientSubscriptionStatusForAssignment(true, 0), "ACTIVE");
});

test("subscription lists show each member's newest record without access status", () => {
  const subscriptions = [
    { id: "newest-a", memberId: "member-a" },
    { id: "member-b", memberId: "member-b" },
    { id: "older-a", memberId: "member-a" },
  ];

  assert.deepEqual(latestSubscriptionPerMember(subscriptions), [
    { id: "newest-a", memberId: "member-a" },
    { id: "member-b", memberId: "member-b" },
  ]);
});

test("a current paid membership is not hidden by a newer pending checkout", () => {
  const now = new Date("2027-01-10T00:00:00.000Z");
  const activeSubscription = {
    id: "active",
    memberId: "member-a",
    status: "ACTIVE",
    endAt: new Date("2027-01-31T00:00:00.000Z"),
  };
  const pendingSubscription = {
    id: "pending",
    memberId: "member-a",
    status: "PENDING",
    endAt: null,
  };

  assert.deepEqual(
    latestSubscriptionPerMember([pendingSubscription, activeSubscription], now),
    [activeSubscription],
  );
  assert.deepEqual(
    latestSubscriptionPerMember([
      pendingSubscription,
      { ...activeSubscription, endAt: new Date("2027-01-01T00:00:00.000Z") },
    ], now),
    [pendingSubscription],
  );
  assert.equal(hasCurrentSubscriptionAccess(activeSubscription, now), true);
});

test("payment installments keep full and partial balances accurate", () => {
  assert.deepEqual(calculatePaymentInstallment(10000, 0, 3500, "PARTIAL"), {
    valid: true,
    paidAmountMinor: 3500,
    pendingBalanceMinor: 6500,
  });
  assert.deepEqual(calculatePaymentInstallment(10000, 3500, 6500, "FULL"), {
    valid: true,
    paidAmountMinor: 10000,
    pendingBalanceMinor: 0,
  });
  assert.deepEqual(calculatePaymentInstallment(10000, 3500, 4000, "FULL"), {
    valid: false,
    reason: "A full payment must cover the pending balance.",
  });
  assert.deepEqual(calculatePaymentInstallment(10000, 0, 10000, "PARTIAL"), {
    valid: false,
    reason: "Choose Full Payment when paying the remaining balance.",
  });
});
