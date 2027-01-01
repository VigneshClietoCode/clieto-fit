import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ApiError } from "@/lib/api";

function encryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return createHash("sha256").update(secret).update("clieto-fit-attendance-qr").digest();
}

export function createAttendanceQrToken(): string {
  return randomBytes(32).toString("base64url");
}

export function attendanceQrTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function encryptAttendanceQrToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptAttendanceQrToken(ciphertext: string): string {
  const [encodedIv, encodedTag, encodedValue, ...extra] = ciphertext.split(".");
  if (!encodedIv || !encodedTag || !encodedValue || extra.length) {
    throw new Error("Stored attendance QR token is malformed.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(encodedIv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function assertAttendanceIdempotencyKey(value: string | null): string {
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new ApiError("A valid Idempotency-Key UUID header is required.", 400);
  }
  return value;
}

export function attendanceGpsDistanceMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export type AttendanceLocationInput = {
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  locationTimestamp?: Date;
};

export type AttendanceLocationSettings = {
  gpsValidationEnabled: boolean;
  gymLatitude: number | null;
  gymLongitude: number | null;
  allowedRadiusMeters: number;
};

export function validateAttendanceLocation(
  input: AttendanceLocationInput,
  settings: AttendanceLocationSettings,
  now: Date,
) {
  if (!settings.gpsValidationEnabled) {
    return {
      locationVerified: null,
      distanceFromGymMeters: null,
      locationAccuracyMeters: null,
    };
  }
  if (
    input.latitude === undefined ||
    input.longitude === undefined ||
    input.accuracyMeters === undefined ||
    input.locationTimestamp === undefined
  ) {
    throw new ApiError("Location is required to verify attendance. Enable location or contact reception.", 400);
  }
  if (
    Math.abs(now.getTime() - input.locationTimestamp.getTime()) > 120_000 ||
    input.locationTimestamp.getTime() > now.getTime() + 15_000
  ) {
    throw new ApiError("Unable to verify your location accurately. Please try again.", 400);
  }
  if (input.accuracyMeters > 100) {
    throw new ApiError("Unable to verify your location accurately. Please try again.", 400);
  }
  if (settings.gymLatitude === null || settings.gymLongitude === null) {
    throw new ApiError("Gym location is not configured. Please contact reception.", 503);
  }

  const exactDistance = attendanceGpsDistanceMeters(
    { latitude: input.latitude, longitude: input.longitude },
    { latitude: settings.gymLatitude, longitude: settings.gymLongitude },
  );
  const distanceFromGymMeters = Math.round(exactDistance);
  const locationVerified = exactDistance <= settings.allowedRadiusMeters;
  if (!locationVerified) {
    throw new ApiError("You must be within the permitted gym location to mark attendance.", 403);
  }
  return {
    locationVerified,
    distanceFromGymMeters,
    locationAccuracyMeters: input.accuracyMeters,
  };
}
