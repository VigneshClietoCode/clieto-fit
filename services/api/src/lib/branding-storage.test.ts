import assert from "node:assert/strict";
import test from "node:test";
import { createGymLogoStorageKey, isSafeLogoStorageKey } from "./branding-storage";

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
