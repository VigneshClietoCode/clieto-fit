import assert from "node:assert/strict";
import test from "node:test";
import { getR2MediaStorageKeys, shouldUseR2MediaStorage } from "./media-storage";

const imageFileName = "01234567-89ab-cdef-0123-456789abcdef.png";

test("production media storage requires the R2 binding even without a Worker user agent", () => {
  assert.equal(shouldUseR2MediaStorage("production", "Node.js"), true);
});

test("local development keeps filesystem storage unless running in a Cloudflare Worker", () => {
  assert.equal(shouldUseR2MediaStorage("development", "Node.js"), false);
  assert.equal(shouldUseR2MediaStorage("development", "Cloudflare-Workers"), true);
});

test("Gym Admin R2 keys put the admin folder before logo or Profile Picture and retain legacy reads", () => {
  assert.deepEqual(getR2MediaStorageKeys("logos", `hari-kumar/${imageFileName}`), [
    `hari-kumar/logo/${imageFileName}`,
    `logos/hari-kumar/${imageFileName}`,
  ]);
  assert.deepEqual(getR2MediaStorageKeys("profile-picture", `hari-kumar/${imageFileName}`), [
    `hari-kumar/Profile Picture/${imageFileName}`,
    `profile-picture/hari-kumar/${imageFileName}`,
  ]);
  assert.deepEqual(getR2MediaStorageKeys("logos", imageFileName), [`logos/${imageFileName}`]);
  assert.deepEqual(getR2MediaStorageKeys("member-photos", imageFileName), [`member-photos/${imageFileName}`]);
});
