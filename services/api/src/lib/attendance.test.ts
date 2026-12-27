import assert from "node:assert/strict";
import test from "node:test";
import {
  assertAttendanceIdempotencyKey,
  attendanceQrTokenHash,
  createAttendanceQrToken,
  decryptAttendanceQrToken,
  encryptAttendanceQrToken,
} from "./attendance";
import { ApiError } from "./api";

test("attendance QR tokens are random, hashed, and encrypted for recovery", () => {
  const previousSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret-that-is-at-least-32-characters-long";
  try {
    const token = createAttendanceQrToken();
    const ciphertext = encryptAttendanceQrToken(token);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(ciphertext, token);
    assert.notEqual(attendanceQrTokenHash(token), token);
    assert.equal(decryptAttendanceQrToken(ciphertext), token);
    assert.throws(() => decryptAttendanceQrToken(`${ciphertext.slice(0, -1)}x`));
  } finally {
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  }
});

test("attendance requests require a valid UUID idempotency key", () => {
  assert.equal(
    assertAttendanceIdempotencyKey("8b24b2f7-433b-4b44-8f04-351280bdf040"),
    "8b24b2f7-433b-4b44-8f04-351280bdf040",
  );
  assert.throws(
    () => assertAttendanceIdempotencyKey("retry"),
    (error: unknown) => error instanceof ApiError && error.status === 400,
  );
});
