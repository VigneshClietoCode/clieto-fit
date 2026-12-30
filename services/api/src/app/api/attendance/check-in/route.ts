import { z } from "zod";
import { NextResponse } from "next/server";
import {
  ApiError,
  handleApiError,
  readJson,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import {
  assertAttendanceIdempotencyKey,
  attendanceGpsDistanceMeters,
  attendanceQrTokenHash,
} from "@/lib/attendance";
import {
  assertMemberMembershipEligibility,
  getAttendanceSettings,
  requireAttendanceGym,
  STATIC_QR_FEATURE,
} from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { localDateForTimeZone } from "@/lib/policies";
import { requirePlatformFeature } from "@/lib/subscriptions";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";

const checkInSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().positive().max(100_000).optional(),
  locationTimestamp: z.coerce.date().optional(),
});

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

async function checkIn(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const idempotencyKey = assertAttendanceIdempotencyKey(request.headers.get("Idempotency-Key"));
    const previous = await db.attendance.findFirst({
      where: { gymId, userId: principal.id, checkInIdempotencyKey: idempotencyKey },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
    });
    if (previous) return NextResponse.json({ attendance: previous });

    const input = checkInSchema.parse(await readJson(request));
    await requirePlatformFeature(gymId, STATIC_QR_FEATURE);
    const tokenHash = attendanceQrTokenHash(input.token);
    const qrCode = await db.gymAttendanceQrCode.findUnique({
      where: { tokenHash },
      select: { id: true, gymId: true, isActive: true, revokedAt: true },
    });
    if (!qrCode || qrCode.gymId !== gymId || qrCode.revokedAt || !qrCode.isActive) {
      throw new ApiError("This attendance QR code is invalid. Please contact reception.", 404);
    }

    const initialSettings = await getAttendanceSettings(gymId);
    if (!initialSettings.staticQrEnabled) {
      throw new ApiError("QR attendance is currently unavailable for this gym. Please contact reception.", 403);
    }
    const now = new Date();
    await assertMemberMembershipEligibility(gymId, principal.id, initialSettings, now);

    const attendance = await db.$transaction(async (transaction) => {
      const replay = await transaction.attendance.findFirst({
        where: { gymId, userId: principal.id, checkInIdempotencyKey: idempotencyKey },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      });
      if (replay) return replay;

      const [activeQr, settings] = await Promise.all([
        transaction.gymAttendanceQrCode.findUnique({
          where: { tokenHash },
          select: { id: true, gymId: true, isActive: true, revokedAt: true },
        }),
        transaction.attendanceSettings.findUnique({ where: { gymId } }),
      ]);
      if (!activeQr || activeQr.gymId !== gymId || activeQr.revokedAt || !activeQr.isActive) {
        throw new ApiError("This attendance QR code is invalid. Please contact reception.", 404);
      }
      if (!settings?.staticQrEnabled) {
        throw new ApiError("QR attendance is currently unavailable for this gym. Please contact reception.", 403);
      }

      let distanceFromGymMeters: number | null = null;
      let locationAccuracyMeters: number | null = null;
      let locationVerified: boolean | null = null;
      if (settings.gpsValidationEnabled) {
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
        distanceFromGymMeters = Math.round(exactDistance);
        locationAccuracyMeters = input.accuracyMeters;
        locationVerified = exactDistance <= settings.allowedRadiusMeters;
        if (!locationVerified) {
          throw new ApiError("You must be within the permitted gym location to mark attendance.", 403);
        }
      }

      const userRows = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${principal.id} AND "gymId" = ${gymId} FOR UPDATE
      `;
      if (userRows.length === 0) throw new ApiError("Member not found in this gym.", 403);
      const localDate = localDateForTimeZone(
        now,
        principal.gymTimezone ?? DEFAULT_TIME_ZONE,
      );
      const openAttendance = await transaction.attendance.findFirst({
        where: { gymId, userId: principal.id, checkedOutAt: null },
        select: { id: true },
      });
      if (openAttendance) throw new ApiError("You are already checked in.", 409);
      if (!settings.allowMultipleVisits || !settings.checkoutEnabled) {
        const todayAttendance = await transaction.attendance.findFirst({
          where: { gymId, userId: principal.id, localDate },
          select: { id: true },
        });
        if (todayAttendance) {
          throw new ApiError("You have already recorded attendance for today.", 409);
        }
      }

      const created = await transaction.attendance.create({
        data: {
          gymId,
          userId: principal.id,
          localDate,
          checkedAt: now,
          checkedOutAt: settings.checkoutEnabled ? null : now,
          durationMinutes: settings.checkoutEnabled ? null : 0,
          attendanceMethod: "STATIC_QR",
          qrCodeId: activeQr.id,
          locationVerified,
          distanceFromGymMeters,
          locationAccuracyMeters,
          checkInIdempotencyKey: idempotencyKey,
        },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      });
      await transaction.gymAttendanceQrCode.update({
        where: { id: activeQr.id },
        data: { lastUsedAt: now },
      });
      return created;
    }, { isolationLevel: "ReadCommitted" });

    return NextResponse.json({ attendance }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return handleApiError(new ApiError("You are already checked in.", 409));
    }
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(checkIn);
