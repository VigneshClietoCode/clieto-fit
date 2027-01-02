import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { isAdultDateOfBirth, latestAdultDateOfBirth } from "@clieto-fit/shared/member-profile";
import {
  assertMemberDeclarationAccepted,
  gymAdminProfileOnboardingSchema,
  isMemberProfileComplete,
  memberProfileUpdateSchema,
} from "./member-profile";
import { localDateForTimeZone } from "./policies";

test("profile completion requires a name, valid birth date, and valid phone", () => {
  const member = {
    firstName: " Amara ",
    dateOfBirth: new Date("2000-04-12T00:00:00.000Z"),
    fitnessGoals: ["STRENGTH_IMPROVEMENT"],
  };

  assert.equal(isMemberProfileComplete(member, "+1 555 123 4567"), true);
  assert.equal(isMemberProfileComplete({ ...member, firstName: " " }, "+1 555 123 4567"), false);
  assert.equal(isMemberProfileComplete({ ...member, dateOfBirth: null }, "+1 555 123 4567"), false);
  assert.equal(isMemberProfileComplete({ ...member, fitnessGoals: [] }, "+1 555 123 4567"), false);
  assert.equal(isMemberProfileComplete(member, "not a phone"), false);
});

test("member declaration checkbox requires explicit acceptance", () => {
  assert.throws(() => assertMemberDeclarationAccepted(undefined), /Accept the member declaration/);
  assert.throws(() => assertMemberDeclarationAccepted(false), /Accept the member declaration/);
  assert.doesNotThrow(() => assertMemberDeclarationAccepted(true));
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
  const today = localDateForTimeZone(new Date(), DEFAULT_TIME_ZONE);
  const tomorrow = new Date(`${today}T00:00:00.000Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const futureDate = tomorrow.toISOString().slice(0, 10);

  assert.equal(memberProfileUpdateSchema.safeParse({ dateOfBirth: futureDate }).success, false);
  assert.equal(memberProfileUpdateSchema.safeParse({ fitnessGoals: ["INVALID_GOAL"] }).success, false);
  assert.equal(memberProfileUpdateSchema.safeParse({ fitnessGoals: [] }).success, false);
  assert.equal(memberProfileUpdateSchema.safeParse({ heightCm: 0 }).success, false);
});

test("profile birth dates require an age of at least 18", () => {
  const now = new Date();
  const latestAdultDate = latestAdultDateOfBirth(now);
  const nextDate = new Date(`${latestAdultDate}T00:00:00.000Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const underageDate = nextDate.toISOString().slice(0, 10);

  assert.equal(isAdultDateOfBirth(latestAdultDate, now), true);
  assert.equal(isAdultDateOfBirth(underageDate, now), false);
  assert.equal(memberProfileUpdateSchema.safeParse({ dateOfBirth: "2015-01-31" }).success, false);
  assert.equal(
    latestAdultDateOfBirth(new Date("2026-02-28T12:00:00.000Z")),
    "2008-02-28",
  );
});

test("gym administrator onboarding requires every personal and address field", () => {
  const profile = {
    firstName: "Vijay",
    lastName: "Member",
    dateOfBirth: "2000-01-31",
    gender: "MALE",
    mobileNumber: "+1 555 123 4567",
    bloodGroup: "B+",
    occupation: "Software Engineer",
    preferredLanguage: "English",
    addressLine1: "9/105, Example Street",
    addressLine2: "Apartment 2",
    city: "Nagercoil",
    state: "Tamil Nadu",
    pinCode: "629301",
    country: "India",
  };

  assert.equal(gymAdminProfileOnboardingSchema.safeParse(profile).success, true);
  assert.equal(
    gymAdminProfileOnboardingSchema.safeParse({ ...profile, dateOfBirth: "2015-01-31" }).success,
    false,
  );
  const optionalFields = new Set(["lastName", "occupation", "preferredLanguage", "addressLine2"]);
  for (const field of Object.keys(profile)) {
    const incompleteProfile = Object.fromEntries(
      Object.entries(profile).filter(([key]) => key !== field),
    );
    assert.equal(
      gymAdminProfileOnboardingSchema.safeParse(incompleteProfile).success,
      optionalFields.has(field),
      optionalFields.has(field) ? `${field} should be optional` : `${field} must be required`,
    );
  }
  assert.equal(
    gymAdminProfileOnboardingSchema.safeParse({
      ...profile,
      lastName: "",
      occupation: " ",
      preferredLanguage: "",
      addressLine2: "",
    }).success,
    true,
  );
  assert.equal(
    gymAdminProfileOnboardingSchema.safeParse({ ...profile, mobileNumber: "" }).success,
    false,
  );
});
