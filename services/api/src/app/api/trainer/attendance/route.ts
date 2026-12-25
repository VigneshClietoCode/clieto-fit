import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  isValidLocalDate,
  localDateForTimeZone,
} from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { NextResponse } from "next/server";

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

    const [records, openAttendance, todayAttendance] = await Promise.all([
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
        },
        orderBy: [{ localDate: "desc" }, { checkedInAt: "desc" }],
      }),
      db.trainerAttendance.findFirst({
        where: { gymId, trainerId: principal.id, checkedOutAt: null },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true },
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
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true },
      }),
    ]);

    return NextResponse.json({
      from,
      to,
      today,
      todayAttendance,
      openAttendance,
      records,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function checkInTrainer() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const checkedInAt = new Date();
    const localDate = localDateForTimeZone(
      checkedInAt,
      principal.gymTimezone ?? DEFAULT_TIME_ZONE,
    );

    const attendance = await db.$transaction(async (transaction) => {
      const openAttendance = await transaction.trainerAttendance.findFirst({
        where: { gymId, trainerId: principal.id, checkedOutAt: null },
        select: { id: true },
      });
      if (openAttendance) {
        throw new ApiError("Check out of your previous attendance before checking in again.", 409);
      }

      const existingAttendance = await transaction.trainerAttendance.findUnique({
        where: {
          gymId_trainerId_localDate: {
            gymId,
            trainerId: principal.id,
            localDate,
          },
        },
        select: { id: true },
      });
      if (existingAttendance) {
        throw new ApiError("You have already recorded attendance for today.", 409);
      }

      return transaction.trainerAttendance.create({
        data: { gymId, trainerId: principal.id, localDate, checkedInAt },
        select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true },
      });
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ attendance }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getTrainerAttendance);
export const POST = withDatabaseRoute(checkInTrainer);
