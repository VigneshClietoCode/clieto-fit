import assert from "node:assert/strict";
import test from "node:test";
import {
  hasOtherActiveShiftAssignment,
  memberShiftListScope,
  memberShiftSchema,
  memberShiftUpdateSchema,
  shiftListScope,
  shiftSchema,
  shiftUpdateSchema,
} from "./shifts";

const validShift = {
  name: "Morning strength",
  trainerId: "cm123456789012345678901234",
  startTime: "06:30",
  endTime: "08:00",
};

test("members cannot have multiple active shift assignments", () => {
  const target = { kind: "trainer" as const, shiftId: "trainer-shift-1" };
  assert.equal(hasOtherActiveShiftAssignment([], target), false);
  assert.equal(hasOtherActiveShiftAssignment([target], target), false);
  assert.equal(
    hasOtherActiveShiftAssignment([{ kind: "trainer", shiftId: "trainer-shift-2" }], target),
    true,
  );
  assert.equal(
    hasOtherActiveShiftAssignment([{ kind: "member", shiftId: "member-shift-1" }], target),
    true,
  );
  const memberTarget = { kind: "member" as const, shiftId: "member-shift-1" };
  assert.equal(
    hasOtherActiveShiftAssignment([{ kind: "trainer", shiftId: "trainer-shift-1" }], memberTarget),
    true,
  );
});

test("shift schedules accept optional gym-local dates, weekdays, and notes", () => {
  const shift = shiftSchema.parse({
    ...validShift,
    scheduledDate: "2026-12-29",
    weekdays: ["MONDAY", "WEDNESDAY"],
    notes: "Strength floor",
  });
  assert.deepEqual(shift.weekdays, ["MONDAY", "WEDNESDAY"]);
  assert.equal(shift.scheduledDate, "2026-12-29");
});

test("shift schedules reject invalid time ranges, dates, and duplicate weekdays", () => {
  assert.equal(shiftSchema.safeParse({ ...validShift, endTime: "06:30" }).success, false);
  assert.equal(shiftSchema.safeParse({ ...validShift, startTime: "24:00" }).success, false);
  assert.equal(shiftSchema.safeParse({ ...validShift, scheduledDate: "2026-02-30" }).success, false);
  assert.equal(shiftSchema.safeParse({ ...validShift, weekdays: ["MONDAY", "MONDAY"] }).success, false);
});

test("shift updates require at least one field and accept active-state changes", () => {
  assert.equal(shiftUpdateSchema.safeParse({}).success, false);
  assert.deepEqual(shiftUpdateSchema.parse({ active: false }), { active: false });
});

test("shift list scope limits Trainers and Members to their own shifts", () => {
  assert.deepEqual(shiftListScope("TRAINER", "trainer-1"), { trainerId: "trainer-1" });
  assert.deepEqual(shiftListScope("USER", "member-1"), {
    assignments: { some: { memberId: "member-1" } },
  });
  assert.deepEqual(shiftListScope("ADMIN", "admin-1"), {});
});

test("member shifts use the shared schedule rules without requiring a Trainer", () => {
  const shift = memberShiftSchema.parse({
    name: "Evening mobility",
    startTime: "18:00",
    endTime: "19:00",
    weekdays: ["TUESDAY", "THURSDAY"],
  });
  assert.deepEqual(shift.weekdays, ["TUESDAY", "THURSDAY"]);
  assert.equal(shift.notes, "");
  assert.equal(memberShiftSchema.safeParse({ ...shift, endTime: "18:00" }).success, false);
});

test("member shift updates require a change and limit Trainers to shifts they created", () => {
  assert.equal(memberShiftUpdateSchema.safeParse({}).success, false);
  assert.deepEqual(memberShiftUpdateSchema.parse({ active: false }), { active: false });
  assert.deepEqual(memberShiftListScope("ADMIN", "admin-1"), {});
  assert.deepEqual(memberShiftListScope("TRAINER", "trainer-1"), { createdById: "trainer-1" });
  assert.deepEqual(memberShiftListScope("USER", "member-1"), {
    assignments: { some: { memberId: "member-1" } },
  });
});
