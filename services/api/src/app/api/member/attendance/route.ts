import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { isValidLocalDate, localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { NextResponse } from "next/server";

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

function attendanceSession(record: {
  id: string;
  localDate: string;
  checkedAt: Date;
  checkedOutAt: Date | null;
}) {
  return {
    id: record.id,
    localDate: record.localDate,
    checkedInAt: record.checkedAt,
    checkedOutAt: record.checkedOutAt,
  };
}

async function getMemberAttendance(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireGymId(principal.gymId);
    const now = new Date();
    const today = localDateForTimeZone(now, principal.gymTimezone ?? DEFAULT_TIME_ZONE);
    const searchParams = new URL(request.url).searchParams;
    const from = searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
    const to = searchParams.get("to") ?? today;
    if (!isValidLocalDate(from) || !isValidLocalDate(to) || from > to || to > today) {
      throw new ApiError("Choose a valid attendance date range.", 400);
    }

    const [records, openRecord, todayRecord] = await Promise.all([
      db.attendance.findMany({
        where: { gymId, userId: principal.id, localDate: { gte: from, lte: to } },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
        orderBy: [{ localDate: "desc" }, { checkedAt: "desc" }],
      }),
      db.attendance.findFirst({
        where: { gymId, userId: principal.id, localDate: today, checkedOutAt: null },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
        orderBy: { checkedAt: "desc" },
      }),
      db.attendance.findUnique({
        where: {
          gymId_userId_localDate: {
            gymId,
            userId: principal.id,
            localDate: today,
          },
        },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
      }),
    ]);

    return NextResponse.json({
      from,
      to,
      today,
      todayAttendance: todayRecord ? attendanceSession(todayRecord) : null,
      openAttendance: openRecord ? attendanceSession(openRecord) : null,
      records: records.map(attendanceSession),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function checkInMember() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireGymId(principal.gymId);
    const checkedAt = new Date();
    const localDate = localDateForTimeZone(
      checkedAt,
      principal.gymTimezone ?? DEFAULT_TIME_ZONE,
    );

    const attendance = await db.$transaction(async (transaction) => {
      const openAttendance = await transaction.attendance.findFirst({
        where: { gymId, userId: principal.id, localDate, checkedOutAt: null },
        select: { id: true },
      });
      if (openAttendance) {
        throw new ApiError("Check out of your previous attendance before checking in again.", 409);
      }

      const todayAttendance = await transaction.attendance.findUnique({
        where: {
          gymId_userId_localDate: {
            gymId,
            userId: principal.id,
            localDate,
          },
        },
        select: { id: true },
      });
      if (todayAttendance) {
        throw new ApiError("You have already recorded attendance for today.", 409);
      }

      return transaction.attendance.create({
        data: { gymId, userId: principal.id, localDate, checkedAt },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
      });
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ attendance: attendanceSession(attendance) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getMemberAttendance);
export const POST = withDatabaseRoute(checkInMember);
