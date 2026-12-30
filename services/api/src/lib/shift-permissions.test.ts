import assert from "node:assert/strict";
import test from "node:test";
import { canManageMemberShift, canManageShiftMembers } from "./shift-permissions";

test("Gym Admins can manage member assignments for any shift", () => {
  assert.equal(canManageShiftMembers("ADMIN", "admin-1", "trainer-1"), true);
});

test("Trainers can manage member assignments only for their own shifts", () => {
  assert.equal(canManageShiftMembers("TRAINER", "trainer-1", "trainer-1"), true);
  assert.equal(canManageShiftMembers("TRAINER", "trainer-2", "trainer-1"), false);
  assert.equal(canManageShiftMembers("USER", "member-1", "trainer-1"), false);
});

test("Gym Admins manage all member shifts while Trainers manage only shifts they created", () => {
  assert.equal(canManageMemberShift("ADMIN", "admin-1", "trainer-1"), true);
  assert.equal(canManageMemberShift("TRAINER", "trainer-1", "trainer-1"), true);
  assert.equal(canManageMemberShift("TRAINER", "trainer-2", "trainer-1"), false);
  assert.equal(canManageMemberShift("USER", "member-1", "trainer-1"), false);
});
