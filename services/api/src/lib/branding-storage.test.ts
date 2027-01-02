import assert from "node:assert/strict";
import test from "node:test";
import {
  createGymAdminMediaStorageKey,
  createGymLogoStorageKey,
  isSafeGymAdminMediaStorageKey,
  isSafeLogoStorageKey,
} from "./branding-storage";

const logoFileName = "01234567-89ab-cdef-0123-456789abcdef.png";

test("gym logos use the Gym ID and fixed filename while allowing existing keys", () => {
  const key = createGymLogoStorageKey("gym123", logoFileName);

  assert.equal(key, "gym123/logo.png");
  assert.equal(isSafeLogoStorageKey(key), true);
  assert.equal(isSafeLogoStorageKey(logoFileName), true);
  assert.equal(isSafeLogoStorageKey(`hari-kumar/${logoFileName}`), true);
  assert.equal(createGymLogoStorageKey("gym123", "01234567-89ab-cdef-0123-456789abcdef.webp"), "gym123/logo.webp");
  assert.equal(isSafeLogoStorageKey(`../${logoFileName}`), false);
  assert.equal(isSafeLogoStorageKey(`gym/${logoFileName}/extra`), false);
  assert.throws(() => createGymLogoStorageKey("../gym admin", logoFileName));
  assert.throws(() => createGymLogoStorageKey("gym-admin", "invalid.png"));
});

test("Gym Admin profile media uses the Gym ID and fixed filename while allowing legacy keys", () => {
  const key = createGymAdminMediaStorageKey("gym123", logoFileName);

  assert.equal(key, "gym123/profile_pic.png");
  assert.equal(isSafeGymAdminMediaStorageKey(key), true);
  assert.equal(isSafeGymAdminMediaStorageKey(`../${logoFileName}`), false);
  assert.equal(isSafeGymAdminMediaStorageKey(`hari-kumar/${logoFileName}`), true);
  assert.equal(
    createGymAdminMediaStorageKey("gym123", "01234567-89ab-cdef-0123-456789abcdef.jpg"),
    "gym123/profile_pic.jpg",
  );
  assert.throws(() => createGymAdminMediaStorageKey("../", logoFileName));
});
