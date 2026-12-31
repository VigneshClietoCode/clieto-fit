import { z } from "zod";
import {
  ApiError,
  handleApiError,
  readJson,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import {
  assertAttendanceIdempotencyKey,
  attendanceQrTokenHash,
  validateAttendanceLocation,
} from "@/lib/attendance";
import {
  getAttendanceSettings,
  STATIC_QR_FEATURE,
} from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  isValidLocalDate,
  localDateForTimeZone,
} from "@/lib/policies";
import { requirePlatformFeature } from "@/lib/subscriptions";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { NextResponse } from "next/server";

const checkInSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().positive().max(100_000).optional(),
  locationTimestamp: z.coerce.date().optional(),
});

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function getTrainerAttendance(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const now = new Date();
    const today = localDateForTimeZone(now, principal.gymTimezone ?? DEFAULT_TIME_ZONE);
    const searchParams = new URL(request.url).searchParams;
    const from = searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
    const to = searchParams.get("to") ?? today;
    if (!isValidLocalDate(from) || !isValidLocalDate(to) || from > to || to > today) {
      throw new ApiError("Choose a valid attendance date range.", 400);
    }

    const [records, openAttendance, todayAttendance, settings] = await Promise.all([
      db.trainerAttendance.findMany({
        where: {
          gymId,
          trainerId: principal.id,
          localDate: { gte: from, lte: to },
        },
        select: {
          id: true,
          localDate: true,
          checkedInAt: true,
          checkedOutAt: true,
          attendanceMethod: true,
        },
        orderBy: [{ localDate: "desc" }, { checkedInAt: "desc" }],
      }),
      db.trainerAttendance.findFirst({
        where: { gymId, trainerId: principal.id, checkedOutAt: null },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true, attendanceMethod: true },
        orderBy: { checkedInAt: "desc" },
      }),
      db.trainerAttendance.findUnique({
        where: {
          gymId_trainerId_localDate: {
            gymId,
            trainerId: principal.id,
            localDate: today,
          },
        },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true, attendanceMethod: true },
      }),
      getAttendanceSettings(gymId),
    ]);

    return NextResponse.json({
      from,
      to,
      today,
      todayAttendance,
      openAttendance,
      records,
      manualAttendanceEnabled: settings.manualAttendanceEnabled,
      staticQrEnabled: settings.staticQrEnabled,
      gpsValidationEnabled: settings.gpsValidationEnabled,
      checkoutEnabled: settings.checkoutEnabled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function checkInTrainer(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const input = checkInSchema.parse(request.body ? await readJson(request) : {});
    const keyHeader = request.headers.get("Idempotency-Key");
    const idempotencyKey = keyHeader
      ? assertAttendanceIdempotencyKey(keyHeader)
      : null;
    if (input.token && !idempotencyKey) {
      throw new ApiError("A valid Idempotency-Key UUID header is required.", 400);
    }
    if (idempotencyKey) {
      const previous = await db.trainerAttendance.findFirst({
        where: { gymId, trainerId: principal.id, checkInIdempotencyKey: idempotencyKey },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true },
      });
      if (previous) return NextResponse.json({ attendance: previous });
    }

    const now = new Date();
    const settings = await getAttendanceSettings(gymId);
    const tokenHash = input.token ? attendanceQrTokenHash(input.token) : null;
    if (input.token) {
      await requirePlatformFeature(gymId, STATIC_QR_FEATURE);
      if (!settings.staticQrEnabled) {
        throw new ApiError("QR attendance is currently unavailable for this gym. Please contact reception.", 403);
      }
    } else if (!settings.manualAttendanceEnabled) {
      throw new ApiError("Manual attendance is currently unavailable for this gym.", 403);
    }

    const localDate = localDateForTimeZone(now, principal.gymTimezone ?? DEFAULT_TIME_ZONE);

    const attendance = await db.$transaction(async (transaction) => {
      const userRows = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${principal.id} AND "gymId" = ${gymId} FOR UPDATE
      `;
      if (userRows.length === 0) throw new ApiError("Trainer not found in this gym.", 403);

      const activeSettings = await transaction.attendanceSettings.findUnique({ where: { gymId } });
      if (!activeSettings) throw new ApiError("Attendance settings are unavailable for this gym.", 503);
      if (input.token ? !activeSettings.staticQrEnabled : !activeSettings.manualAttendanceEnabled) {
        throw new ApiError(
          input.token
            ? "QR attendance is currently unavailable for this gym. Please contact reception."
            : "Manual attendance is currently unavailable for this gym.",
          403,
        );
      }
      const activeQr = tokenHash
        ? await transaction.gymAttendanceQrCode.findUnique({
          where: { tokenHash },
          select: { id: true, gymId: true, isActive: true, revokedAt: true },
        })
        : null;
      if (tokenHash) {
        if (!activeQr || activeQr.gymId !== gymId || activeQr.revokedAt || !activeQr.isActive) {
          throw new ApiError("This attendance QR code is invalid. Please contact reception.", 404);
        }
      }
      if (idempotencyKey) {
        const replay = await transaction.trainerAttendance.findFirst({
          where: { gymId, trainerId: principal.id, checkInIdempotencyKey: idempotencyKey },
          select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true },
        });
        if (replay) return replay;
      }
      const location = input.token
        ? validateAttendanceLocation(input, activeSettings, now)
        : {
            locationVerified: null,
            distanceFromGymMeters: null,
            locationAccuracyMeters: null,
          };
      const openAttendance = await transaction.trainerAttendance.findFirst({
        where: { gymId, trainerId: principal.id, checkedOutAt: null },
        select: { id: true },
      });
      if (openAttendance) {
        throw new ApiError("Check out of your previous attendance before checking in again.", 409);
      }

      const existingAttendance = await transaction.trainerAttendance.findUnique({
        where: { gymId_trainerId_localDate: { gymId, trainerId: principal.id, localDate } },
        select: { id: true },
      });
      if (existingAttendance) {
        throw new ApiError("You have already recorded attendance for today.", 409);
      }

      const created = await transaction.trainerAttendance.create({
        data: {
          gymId,
          trainerId: principal.id,
          localDate,
          checkedInAt: now,
          attendanceMethod: input.token ? "STATIC_QR" : "MANUAL",
          qrCodeId: activeQr?.id ?? null,
          checkInIdempotencyKey: idempotencyKey,
          ...location,
        },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true, attendanceMethod: true },
      });
      if (activeQr) {
        await transaction.gymAttendanceQrCode.update({
          where: { id: activeQr.id },
          data: { lastUsedAt: now },
        });
      }
      return created;
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ attendance }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return handleApiError(new ApiError("You have already recorded attendance for today.", 409));
    }
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getTrainerAttendance);
export const POST = withDatabaseRoute(checkInTrainer);
