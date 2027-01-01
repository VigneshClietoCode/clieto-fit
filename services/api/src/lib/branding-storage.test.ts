import assert from "node:assert/strict";
import test from "node:test";
import {
  createGymAdminMediaStorageKey,
  createGymLogoStorageKey,
  isSafeGymAdminMediaStorageKey,
  isSafeLogoStorageKey,
} from "./branding-storage";

const logoFileName = "01234567-89ab-cdef-0123-456789abcdef.png";

test("gym logos use a sanitized administrator-name folder and allow existing flat keys", () => {
  const key = createGymLogoStorageKey("Hari Kumar", logoFileName);

  assert.equal(key, `hari-kumar/${logoFileName}`);
  assert.equal(isSafeLogoStorageKey(key), true);
  assert.equal(isSafeLogoStorageKey(logoFileName), true);
  assert.equal(isSafeLogoStorageKey(`../${logoFileName}`), false);
  assert.equal(isSafeLogoStorageKey(`gym/${logoFileName}/extra`), false);
  assert.equal(createGymLogoStorageKey("../gym admin", logoFileName), `gym-admin/${logoFileName}`);
  assert.throws(() => createGymLogoStorageKey("gym-admin", "invalid.png"));
});

test("Gym Admin profile media keys use a sanitized admin folder and validate the full path", () => {
  const key = createGymAdminMediaStorageKey("Hári Kumar", logoFileName);

  assert.equal(key, `hari-kumar/${logoFileName}`);
  assert.equal(isSafeGymAdminMediaStorageKey(key), true);
  assert.equal(isSafeGymAdminMediaStorageKey(`../${logoFileName}`), false);
  assert.equal(createGymAdminMediaStorageKey("../", logoFileName), `gym-administrator/${logoFileName}`);
});
