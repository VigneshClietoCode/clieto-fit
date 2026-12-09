import assert from "node:assert/strict";
import test from "node:test";
import {
  isMemberProfileComplete,
  memberProfileUpdateSchema,
} from "./member-profile";

test("profile completion requires a name, valid birth date, and valid phone", () => {
  const member = {
    firstName: " Amara ",
    dateOfBirth: new Date("2000-04-12T00:00:00.000Z"),
  };

  assert.equal(isMemberProfileComplete(member, "+1 555 123 4567"), true);
  assert.equal(isMemberProfileComplete({ ...member, firstName: " " }, "+1 555 123 4567"), false);
  assert.equal(isMemberProfileComplete({ ...member, dateOfBirth: null }, "+1 555 123 4567"), false);
  assert.equal(isMemberProfileComplete(member, "not a phone"), false);
});

test("profile updates allow optional disclosures and valid multi-select goals", () => {
  const result = memberProfileUpdateSchema.safeParse({
    firstName: "Amara",
    dateOfBirth: "2000-04-12",
    mobileNumber: "+1 555 123 4567",
    fitnessGoals: ["STRENGTH_IMPROVEMENT", "GENERAL_FITNESS"],
  });

  assert.equal(result.success, true);
});

test("profile updates reject future birth dates, invalid goals, and non-positive measurements", () => {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(`${today}T00:00:00.000Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const futureDate = tomorrow.toISOString().slice(0, 10);

  assert.equal(memberProfileUpdateSchema.safeParse({ dateOfBirth: futureDate }).success, false);
  assert.equal(memberProfileUpdateSchema.safeParse({ fitnessGoals: ["INVALID_GOAL"] }).success, false);
  assert.equal(memberProfileUpdateSchema.safeParse({ heightCm: 0 }).success, false);
});
