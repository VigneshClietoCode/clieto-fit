import assert from "node:assert/strict";
import test from "node:test";
import {
  assertAttendanceIdempotencyKey,
  attendanceQrTokenHash,
  createAttendanceQrToken,
  decryptAttendanceQrToken,
  encryptAttendanceQrToken,
  validateAttendanceLocation,
} from "./attendance";
import { ApiError } from "./api";
import { recoverUniqueConstraintRace } from "./attendance-api";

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
    const [iv, tag, encrypted] = ciphertext.split(".");
    assert.ok(iv && tag && encrypted);
    const corruptedTag = `${tag[0] === "A" ? "B" : "A"}${tag.slice(1)}`;
    assert.throws(() => decryptAttendanceQrToken(`${iv}.${corruptedTag}.${encrypted}`));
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

test("attendance settings recover from a concurrent create when the winner is readable", async () => {
  const uniqueError = { code: "P2002" };
  const settings = { id: "settings" };

  assert.equal(
    await recoverUniqueConstraintRace(uniqueError, async () => settings),
    settings,
  );
});

test("attendance settings do not hide unrelated or unresolved unique errors", async () => {
  const unrelatedError = new Error("database unavailable");
  await assert.rejects(
    recoverUniqueConstraintRace(unrelatedError, async () => null),
    (error: unknown) => error === unrelatedError,
  );

  const uniqueError = { code: "23505" };
  await assert.rejects(
    recoverUniqueConstraintRace(uniqueError, async () => null),
    (error: unknown) => error === uniqueError,
  );
});

test("GPS verification returns unverified location when disabled", () => {
  assert.deepEqual(
    validateAttendanceLocation({}, {
      gpsValidationEnabled: false,
      gymLatitude: null,
      gymLongitude: null,
      allowedRadiusMeters: 100,
    }, new Date()),
    {
      locationVerified: null,
      distanceFromGymMeters: null,
      locationAccuracyMeters: null,
    },
  );
});

test("GPS verification requires a recent accurate location within the gym radius", () => {
  const now = new Date("2026-12-31T12:00:00.000Z");
  const settings = {
    gpsValidationEnabled: true,
    gymLatitude: 12.9716,
    gymLongitude: 77.5946,
    allowedRadiusMeters: 100,
  };
  assert.deepEqual(
    validateAttendanceLocation({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyMeters: 10,
      locationTimestamp: now,
    }, settings, now),
    {
      locationVerified: true,
      distanceFromGymMeters: 0,
      locationAccuracyMeters: 10,
    },
  );
  assert.throws(
    () => validateAttendanceLocation({}, settings, now),
    (error: unknown) => error instanceof ApiError && error.status === 400,
  );
  assert.throws(
    () => validateAttendanceLocation({
      latitude: 13,
      longitude: 77.5946,
      accuracyMeters: 10,
      locationTimestamp: now,
    }, settings, now),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
});
