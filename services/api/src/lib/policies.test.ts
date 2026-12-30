import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, requireRoles } from "./api";
import {
  currentBillingMonth,
  billingMonthForTimeZone,
  attendanceGpsDistanceMeters,
  canTransitionTicketStatus,
  isValidLocalDate,
  isPaymentFullyPaid,
  localDateForTimeZone,
  summarizeTrainerAttendance,
  ticketNotificationWhere,
} from "./policies";
import { contactPhoneSchema } from "./validation";

test("attendance dates use the gym timezone, including day boundaries", () => {
  const instant = new Date("2026-03-01T01:30:00.000Z");
  assert.equal(localDateForTimeZone(instant, "America/Los_Angeles"), "2026-02-28");
  assert.equal(localDateForTimeZone(instant, "Asia/Kolkata"), "2026-03-01");
});

test("attendance date filters accept real calendar dates only", () => {
  assert.equal(isValidLocalDate("2026-12-25"), true);
  assert.equal(isValidLocalDate("2026-02-29"), false);
  assert.equal(isValidLocalDate("12/25/2026"), false);
});

test("attendance GPS distance uses the Haversine formula", () => {
  assert.equal(
    attendanceGpsDistanceMeters(
      { latitude: 12.9716, longitude: 77.5946 },
      { latitude: 12.9716, longitude: 77.5946 },
    ),
    0,
  );
  assert.ok(
    Math.abs(
      attendanceGpsDistanceMeters(
        { latitude: 0, longitude: 0 },
        { latitude: 0, longitude: 1 },
      ) - 111_195,
    ) < 100,
  );
});

test("trainer attendance summaries count completed and active shift hours", () => {
  const records = [
    {
      id: "completed",
      localDate: "2026-12-23",
      checkedInAt: new Date("2026-12-23T09:00:00.000Z"),
      checkedOutAt: new Date("2026-12-23T17:30:00.000Z"),
    },
    {
      id: "active",
      localDate: "2026-12-24",
      checkedInAt: new Date("2026-12-24T09:00:00.000Z"),
      checkedOutAt: null,
    },
  ];
  assert.deepEqual(
    summarizeTrainerAttendance(records, "active", new Date("2026-12-24T12:00:00.000Z")),
    [{ month: "2026-12", daysPresent: 2, totalMinutes: 690 }],
  );
});

test("only a fully covered PAID record counts as paid", () => {
  assert.equal(isPaymentFullyPaid("PAID", 5000, 5000), true);
  assert.equal(isPaymentFullyPaid("PAID", 4999, 5000), false);
  assert.equal(isPaymentFullyPaid("PARTIAL", 5000, 5000), false);
  assert.equal(isPaymentFullyPaid("OVERDUE", 5000, 5000), false);
  assert.equal(isPaymentFullyPaid("REFUNDED", 5000, 5000), false);
});

test("server role checks deny members from admin-only operations", () => {
  assert.throws(
    () => requireRoles({ role: "USER" }, ["ADMIN"]),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
  assert.throws(
    () => requireRoles({ role: "TRAINER" }, ["ADMIN"]),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
  assert.doesNotThrow(() => requireRoles({ role: "ADMIN" }, ["ADMIN", "PLATFORM_ADMIN"]));
});

test("gym admins, trainers, and members can create support tickets", () => {
  assert.doesNotThrow(() => requireRoles({ role: "ADMIN" }, ["ADMIN", "USER"]));
  assert.doesNotThrow(() => requireRoles({ role: "TRAINER" }, ["ADMIN", "TRAINER", "USER"]));
  assert.doesNotThrow(() => requireRoles({ role: "USER" }, ["ADMIN", "USER"]));
  assert.throws(
    () => requireRoles({ role: "PLATFORM_ADMIN" }, ["ADMIN", "USER"]),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
});

test("billing periods use a stable YYYY-MM format", () => {
  assert.equal(currentBillingMonth(new Date("2026-01-31T20:00:00.000Z")), "2026-02");
  assert.equal(
    billingMonthForTimeZone(new Date("2026-03-01T02:00:00.000Z"), "America/Los_Angeles"),
    "2026-02",
  );
});

test("ticket status transitions follow the support workflow", () => {
  assert.equal(canTransitionTicketStatus("NEW", "IN_PROGRESS"), true);
  assert.equal(canTransitionTicketStatus("IN_PROGRESS", "ON_HOLD"), true);
  assert.equal(canTransitionTicketStatus("RESOLVED", "IN_PROGRESS"), true);
  assert.equal(canTransitionTicketStatus("RESOLVED", "CLOSED"), true);
  assert.equal(canTransitionTicketStatus("CLOSED", "IN_PROGRESS"), false);
  assert.equal(canTransitionTicketStatus("NEW", "CLOSED"), false);
});

test("ticket notification counts are scoped to the current account", () => {
  const since = new Date("2026-11-23T12:00:00.000Z");
  assert.deepEqual(ticketNotificationWhere({ id: "platform", role: "PLATFORM_ADMIN" }, since), {
    updatedAt: { gt: since },
  });
  for (const role of ["ADMIN", "TRAINER", "USER"]) {
    assert.deepEqual(ticketNotificationWhere({ id: "requester", role }, since), {
      updatedAt: { gt: since },
      reporterId: "requester",
    });
  }
});

test("contact numbers accept formatted international digits and reject invalid values", () => {
  assert.equal(contactPhoneSchema.parse("+91 (98765) 43210"), "+91 (98765) 43210");
  assert.equal(contactPhoneSchema.safeParse("123-ABC").success, false);
  assert.equal(contactPhoneSchema.safeParse("+123456").success, false);
});
