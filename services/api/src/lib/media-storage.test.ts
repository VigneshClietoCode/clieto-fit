import assert from "node:assert/strict";
import test from "node:test";
import {
  getR2MediaStorageKeys,
  putR2MediaObject,
  shouldUseR2MediaStorage,
  type MediaBucket,
} from "./media-storage";

const imageFileName = "01234567-89ab-cdef-0123-456789abcdef.png";

test("production media storage requires the R2 binding even without a Worker user agent", () => {
  assert.equal(shouldUseR2MediaStorage("production", "Node.js"), true);
});

test("local development keeps filesystem storage unless running in a Cloudflare Worker", () => {
  assert.equal(shouldUseR2MediaStorage("development", "Node.js"), false);
  assert.equal(shouldUseR2MediaStorage("development", "Cloudflare-Workers"), true);
});

test("Gym image keys use Gym code and role folders while retaining legacy reads", () => {
  assert.deepEqual(getR2MediaStorageKeys("logos", "GYM-CL/gym-logo.final.png"), [
    "GYM-CL/gym-logo.final.png",
  ]);
  assert.deepEqual(
    getR2MediaStorageKeys("gym-profile-images", "GYM-CL/trainer_profile/coach.jpg"),
    ["GYM-CL/trainer_profile/coach.jpg"],
  );
  assert.deepEqual(getR2MediaStorageKeys("profile-picture", "GYM-CL/profile_pic.webp"), [
    "GYM-CL/profile_pic.webp",
  ]);
  assert.deepEqual(
    getR2MediaStorageKeys("logos", "cm123456789012345678901234/logo.png"),
    ["cm123456789012345678901234/logo.png"],
  );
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

test("conditional R2 writes prevent duplicate overwrites and permit replacement of an owned object", async () => {
  const objects = new Map<string, { bytes: Uint8Array; etag: string }>();
  let nextEtag = 0;
  let headCount = 0;
  let releaseHeads: () => void = () => {};
  const bothHeads = new Promise<void>((resolve) => {
    releaseHeads = resolve;
  });
  const bucket: MediaBucket = {
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const copy = new Uint8Array(new ArrayBuffer(object.bytes.byteLength));
      copy.set(object.bytes);
      return {
        etag: object.etag,
        arrayBuffer: async () => copy.buffer,
      };
    },
    async head(key) {
      headCount += 1;
      if (headCount === 2) releaseHeads();
      await bothHeads;
      return objects.get(key) ?? null;
    },
    async put(key, bytes, options) {
      const existing = objects.get(key);
      if (options.onlyIf.etagDoesNotMatch === "*" && existing) return null;
      if (options.onlyIf.etagMatches && existing?.etag !== options.onlyIf.etagMatches) return null;
      if (options.onlyIf.etagMatches && !existing) return null;
      const object = { bytes: Uint8Array.from(bytes), etag: `etag-${++nextEtag}` };
      objects.set(key, object);
      return { etag: object.etag };
    },
    async delete(key) {
      objects.delete(key);
    },
  };

  const concurrentWrites = await Promise.allSettled([
    putR2MediaObject(bucket, "GYM-CL/member_profile/avatar.png", new Uint8Array([1]), "image/png"),
    putR2MediaObject(bucket, "GYM-CL/member_profile/avatar.png", new Uint8Array([2]), "image/png"),
  ]);
  assert.equal(concurrentWrites.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(concurrentWrites.filter((result) => result.status === "rejected").length, 1);
  const owner = objects.get("GYM-CL/member_profile/avatar.png");
  assert.ok(owner);

  await putR2MediaObject(
    bucket,
    "GYM-CL/member_profile/avatar.png",
    new Uint8Array([3]),
    "image/png",
    true,
  );
  const replaced = objects.get("GYM-CL/member_profile/avatar.png");
  assert.ok(replaced);
  assert.deepEqual([...replaced.bytes], [3]);
});
