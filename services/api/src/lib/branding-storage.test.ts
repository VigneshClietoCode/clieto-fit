import assert from "node:assert/strict";
import test from "node:test";
import { createGymLogoStorageKey, isSafeLogoStorageKey } from "./branding-storage";

const logoFileName = "01234567-89ab-cdef-0123-456789abcdef.png";

test("gym logos use a safe slug prefix and allow existing flat keys", () => {
  const key = createGymLogoStorageKey("north-side-fitness", logoFileName);

  assert.equal(key, `north-side-fitness/${logoFileName}`);
  assert.equal(isSafeLogoStorageKey(key), true);
  assert.equal(isSafeLogoStorageKey(logoFileName), true);
  assert.equal(isSafeLogoStorageKey(`../${logoFileName}`), false);
  assert.equal(isSafeLogoStorageKey(`gym/${logoFileName}/extra`), false);
  assert.throws(() => createGymLogoStorageKey("../gym", logoFileName));
});
