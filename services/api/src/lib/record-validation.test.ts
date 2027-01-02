import assert from "node:assert/strict";
import test from "node:test";
import {
  memberSchema,
  memberUpdateSchema,
  trainerSchema,
  trainerUpdateSchema,
} from "./record-validation";

const account = {
  name: "Taylor Morgan",
  email: "taylor@example.com",
  password: "temporary-password-123",
};

test("Member creation requires a valid contact number", () => {
  assert.equal(memberSchema.safeParse(account).success, false);
  assert.equal(memberSchema.safeParse({ ...account, phone: "   " }).success, false);
  assert.equal(memberSchema.safeParse({ ...account, phone: null }).success, false);
  assert.equal(memberSchema.safeParse({ ...account, phone: "+1 555 123 4567" }).success, true);
});

test("Trainer creation requires a contact number and updates cannot clear it", () => {
  assert.equal(trainerSchema.safeParse(account).success, false);
  assert.equal(trainerSchema.safeParse({ ...account, phone: "+1 555 123 4567" }).success, true);
  assert.equal(trainerUpdateSchema.safeParse({ phone: null }).success, false);
  assert.equal(trainerUpdateSchema.safeParse({ status: "ACTIVE" }).success, true);
});

test("Member updates accept a valid contact number but reject clearing it", () => {
  assert.equal(memberUpdateSchema.safeParse({ phone: "+1 555 123 4567" }).success, true);
  assert.equal(memberUpdateSchema.safeParse({ phone: null }).success, false);
});
