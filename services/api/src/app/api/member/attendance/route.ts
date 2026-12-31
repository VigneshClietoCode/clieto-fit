import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { assertAttendanceIdempotencyKey } from "@/lib/attendance";
import {
  assertMemberMembershipEligibility,
  getAttendanceSettings,
  requireAttendanceGym,
} from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { isValidLocalDate, localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { NextResponse } from "next/server";

function attendanceSession(record: {
  id: string;
  localDate: string;
  checkedAt: Date;
  checkedOutAt: Date | null;
  attendanceMethod?: string;
  durationMinutes?: number | null;
}) {
  return {
    id: record.id,
    localDate: record.localDate,
    checkedInAt: record.checkedAt,
    checkedOutAt: record.checkedOutAt,
    attendanceMethod: record.attendanceMethod,
    durationMinutes: record.durationMinutes ?? null,
  };
}

async function getMemberAttendance(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const now = new Date();
    const today = localDateForTimeZone(now, principal.gymTimezone ?? DEFAULT_TIME_ZONE);
    const searchParams = new URL(request.url).searchParams;
    const from = searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
    const to = searchParams.get("to") ?? today;
    if (!isValidLocalDate(from) || !isValidLocalDate(to) || from > to || to > today) {
      throw new ApiError("Choose a valid attendance date range.", 400);
    }

    const [records, openRecord, todayRecord, settings] = await Promise.all([
      db.attendance.findMany({
        where: { gymId, userId: principal.id, localDate: { gte: from, lte: to } },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, attendanceMethod: true },
        orderBy: [{ localDate: "desc" }, { checkedAt: "desc" }],
      }),
      db.attendance.findFirst({
        where: { gymId, userId: principal.id, checkedOutAt: null },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true, attendanceMethod: true },
        orderBy: { checkedAt: "desc" },
      }),
      db.attendance.findFirst({
        where: { gymId, userId: principal.id, localDate: today },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true, attendanceMethod: true },
        orderBy: { checkedAt: "desc" },
      }),
      getAttendanceSettings(gymId),
    ]);

    return NextResponse.json({
      from,
      to,
      today,
      todayAttendance: todayRecord ? attendanceSession(todayRecord) : null,
      openAttendance: openRecord ? attendanceSession(openRecord) : null,
      records: records.map(attendanceSession),
      manualAttendanceEnabled: settings.manualAttendanceEnabled,
      staticQrEnabled: settings.staticQrEnabled,
      gpsValidationEnabled: settings.gpsValidationEnabled,
      checkoutEnabled: settings.checkoutEnabled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function checkInMember(_request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const idempotencyKey = assertAttendanceIdempotencyKey(_request.headers.get("Idempotency-Key"));
    const previous = await db.attendance.findFirst({
      where: { gymId, userId: principal.id, checkInIdempotencyKey: idempotencyKey },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
    });
    if (previous) return NextResponse.json({ attendance: previous });

    const now = new Date();
    const initialSettings = await getAttendanceSettings(gymId);
    if (!initialSettings.manualAttendanceEnabled) {
      throw new ApiError("Manual attendance is currently unavailable for this gym.", 403);
    }
    await assertMemberMembershipEligibility(gymId, principal.id, initialSettings, now);
    const attendance = await db.$transaction(async (transaction) => {
      const replay = await transaction.attendance.findFirst({
        where: { gymId, userId: principal.id, checkInIdempotencyKey: idempotencyKey },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      });
      if (replay) return replay;

      const settings = await transaction.attendanceSettings.findUnique({ where: { gymId } });
      if (!settings?.manualAttendanceEnabled) {
        throw new ApiError("Manual attendance is currently unavailable for this gym.", 403);
      }
      const userRows = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${principal.id} AND "gymId" = ${gymId} FOR UPDATE
      `;
      if (userRows.length === 0) throw new ApiError("Member not found in this gym.", 403);

      const localDate = localDateForTimeZone(now, principal.gymTimezone ?? DEFAULT_TIME_ZONE);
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
        if (todayAttendance) throw new ApiError("You have already recorded attendance for today.", 409);
      }

      return transaction.attendance.create({
        data: {
          gymId,
          userId: principal.id,
          localDate,
          checkedAt: now,
          checkedOutAt: settings.checkoutEnabled ? null : now,
          durationMinutes: settings.checkoutEnabled ? null : 0,
          attendanceMethod: "MANUAL",
          checkInIdempotencyKey: idempotencyKey,
        },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      });
    }, { isolationLevel: "ReadCommitted" });
    return NextResponse.json({ attendance }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return handleApiError(new ApiError("You are already checked in.", 409));
    }
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getMemberAttendance);
export const POST = withDatabaseRoute(checkInMember);
