import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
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

test("client assignment is pending without payment unless the plan includes a trial", () => {
  assert.equal(clientSubscriptionStatusForAssignment(false, 0), "PENDING");
  assert.equal(clientSubscriptionStatusForAssignment(false, 14), "TRIAL");
  assert.equal(clientSubscriptionStatusForAssignment(true, 0), "ACTIVE");
});
