import assert from "node:assert/strict";
import test from "node:test";
import { shouldUseR2MediaStorage } from "./media-storage";

test("production media storage requires the R2 binding even without a Worker user agent", () => {
  assert.equal(shouldUseR2MediaStorage("production", "Node.js"), true);
});

test("local development keeps filesystem storage unless running in a Cloudflare Worker", () => {
  assert.equal(shouldUseR2MediaStorage("development", "Node.js"), false);
  assert.equal(shouldUseR2MediaStorage("development", "Cloudflare-Workers"), true);
});
