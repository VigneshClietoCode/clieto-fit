import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  calculateGymMembershipCharge,
  clientSubscriptionStatusForAssignment,
  SUBSCRIPTION_STATUSES,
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

test("client assignment is pending without payment unless the plan includes a trial", () => {
  assert.equal(clientSubscriptionStatusForAssignment(false, 0), "PENDING");
  assert.equal(clientSubscriptionStatusForAssignment(false, 14), "TRIAL");
  assert.equal(clientSubscriptionStatusForAssignment(true, 0), "ACTIVE");
});
