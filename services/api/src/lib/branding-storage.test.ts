import assert from "node:assert/strict";
import test from "node:test";
import {
  createGymProfileImageStorageKey,
  createGymLogoStorageKey,
  isSafeGymAdminMediaStorageKey,
  isSafeGymProfileImageStorageKey,
  isSafeImageFileName,
  isSafeLogoStorageKey,
} from "./branding-storage";

const logoFileName = "01234567-89ab-cdef-0123-456789abcdef.png";

test("gym logos use the Gym code and original filename while allowing existing keys", () => {
  const key = createGymLogoStorageKey("GYM-CL", logoFileName);

  assert.equal(key, `GYM-CL/${logoFileName}`);
  assert.equal(isSafeLogoStorageKey(key), true);
  assert.equal(isSafeLogoStorageKey(logoFileName), true);
  assert.equal(isSafeLogoStorageKey(`hari-kumar/${logoFileName}`), true);
  assert.equal(
    createGymLogoStorageKey("GYM-CL-01", "gym-logo.final.webp"),
    "GYM-CL-01/gym-logo.final.webp",
  );
  assert.equal(isSafeLogoStorageKey(`../${logoFileName}`), false);
  assert.equal(isSafeLogoStorageKey(`gym/${logoFileName}/extra`), false);
  assert.equal(isSafeLogoStorageKey("GYM-CL/../../logo.png"), false);
  assert.throws(() => createGymLogoStorageKey("../gym admin", logoFileName));
  assert.throws(() => createGymLogoStorageKey("gym-admin", "logo.gif"));
});

test("Gym Admin, Trainer, and Member profile keys use category folders and original filenames", () => {
  const adminKey = createGymProfileImageStorageKey("GYM-CL", "ADMIN", "Admin avatar.png");
  const trainerKey = createGymProfileImageStorageKey("GYM-CL", "TRAINER", "coach.jpg");
  const memberKey = createGymProfileImageStorageKey("GYM-CL", "USER", "member.jpeg");

  assert.equal(adminKey, "GYM-CL/admin_profile/Admin avatar.png");
  assert.equal(trainerKey, "GYM-CL/trainer_profile/coach.jpg");
  assert.equal(memberKey, "GYM-CL/member_profile/member.jpeg");
  assert.equal(isSafeGymProfileImageStorageKey(adminKey), true);
  assert.equal(isSafeGymProfileImageStorageKey(trainerKey), true);
  assert.equal(isSafeGymProfileImageStorageKey(memberKey), true);
  assert.notEqual(
    createGymProfileImageStorageKey("GYM-OTHER", "USER", "member.jpeg"),
    memberKey,
  );
  assert.equal(isSafeGymProfileImageStorageKey("GYM-CL/other/member.png"), false);
  assert.equal(isSafeGymAdminMediaStorageKey("GYM-CL/profile_pic.png"), true);
  assert.equal(isSafeGymAdminMediaStorageKey(`../${logoFileName}`), false);
  assert.equal(isSafeGymAdminMediaStorageKey(`hari-kumar/${logoFileName}`), true);
  assert.equal(isSafeImageFileName("portrait.jpeg"), true);
  assert.equal(isSafeImageFileName("../portrait.jpg"), false);
  assert.equal(isSafeImageFileName(".hidden.png"), false);
  assert.throws(() => createGymProfileImageStorageKey("../", "ADMIN", logoFileName));
});
