import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { getAttendanceSettings } from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { isValidLocalDate, localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { NextResponse } from "next/server";
import { z } from "zod";

const trainerCheckInSchema = z.object({ trainerId: z.string().cuid() });

async function getGymTrainerAttendance(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = principal.gymId;
    if (!gymId) throw new ApiError("Gym access is required.", 403);

    const timeZone = principal.gymTimezone ?? DEFAULT_TIME_ZONE;
    const today = localDateForTimeZone(new Date(), timeZone);
    const searchParams = new URL(request.url).searchParams;
    const from = searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
    const to = searchParams.get("to") ?? today;
    if (!isValidLocalDate(from) || !isValidLocalDate(to) || from > to || to > today) {
      throw new ApiError("Choose a valid attendance date range.", 400);
    }

    const [results, settings] = await Promise.all([
      db.trainerAttendance.findMany({
        where: {
          gymId,
          localDate: { gte: from, lte: to },
        },
        select: {
          id: true,
          localDate: true,
          checkedInAt: true,
          checkedOutAt: true,
          attendanceMethod: true,
          trainer: { select: { id: true, name: true, email: true, trainerCode: true } },
        },
        orderBy: [{ localDate: "desc" }, { checkedInAt: "desc" }],
        take: 501,
      }),
      getAttendanceSettings(gymId),
    ]);

    return NextResponse.json({
      from,
      to,
      today,
      records: results.slice(0, 500),
      hasMore: results.length > 500,
      manualAttendanceEnabled: settings.manualAttendanceEnabled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function recordGymTrainerCheckIn(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = principal.gymId;
    if (!gymId) throw new ApiError("Gym access is required.", 403);

    const settings = await getAttendanceSettings(gymId);
    if (!settings.manualAttendanceEnabled) {
      throw new ApiError("Manual attendance is currently unavailable for this gym.", 403);
    }
    const { trainerId } = trainerCheckInSchema.parse(await readJson(request));
    const checkedInAt = new Date();
    const localDate = localDateForTimeZone(
      checkedInAt,
      principal.gymTimezone ?? DEFAULT_TIME_ZONE,
    );
    const attendance = await db.$transaction(async (transaction) => {
      const activeSettings = await transaction.attendanceSettings.findUnique({ where: { gymId } });
      if (!activeSettings?.manualAttendanceEnabled) {
        throw new ApiError("Manual attendance is currently unavailable for this gym.", 403);
      }
      const trainer = await transaction.user.findFirst({
        where: {
          id: trainerId,
          gymId,
          role: "TRAINER",
          status: "ACTIVE",
        },
        select: { id: true },
      });
      if (!trainer) throw new ApiError("Active trainer not found in this gym.", 404);

      const openAttendance = await transaction.trainerAttendance.findFirst({
        where: { gymId, trainerId, checkedOutAt: null },
        select: { id: true },
      });
      if (openAttendance) {
        throw new ApiError("This trainer already has an open attendance session.", 409);
      }

      const existingAttendance = await transaction.trainerAttendance.findUnique({
        where: { gymId_trainerId_localDate: { gymId, trainerId, localDate } },
        select: { id: true },
      });
      if (existingAttendance) {
        throw new ApiError("This trainer already has attendance recorded for today.", 409);
      }

      return transaction.trainerAttendance.create({
        data: { gymId, trainerId, localDate, checkedInAt, attendanceMethod: "MANUAL" },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true, attendanceMethod: true },
      });
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ attendance }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getGymTrainerAttendance);
export const POST = withDatabaseRoute(recordGymTrainerCheckIn);
