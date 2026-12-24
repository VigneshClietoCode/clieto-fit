import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  billingMonthForTimeZone,
  localDateForTimeZone,
  summarizeTrainerAttendance,
} from "@/lib/policies";
import { NextResponse } from "next/server";

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

function offsetMonth(month: string, offset: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function getTrainerAttendance(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const now = new Date();
    const currentMonth = billingMonthForTimeZone(now, principal.gymTimezone ?? "UTC");
    const month = new URL(request.url).searchParams.get("month") ?? currentMonth;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > currentMonth) {
      throw new ApiError("Choose a valid attendance month.", 400);
    }

    const startDate = `${offsetMonth(month, -11)}-01`;
    const endDate = `${offsetMonth(month, 1)}-01`;
    const today = localDateForTimeZone(now, principal.gymTimezone ?? "UTC");
    const [records, openAttendance, todayAttendance] = await Promise.all([
      db.trainerAttendance.findMany({
        where: {
          gymId,
          trainerId: principal.id,
          localDate: { gte: startDate, lt: endDate },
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

    const summariesByMonth = new Map(
      summarizeTrainerAttendance(records, openAttendance?.id ?? null, now)
        .map((summary) => [summary.month, summary]),
    );
    const monthlySummaries = Array.from({ length: 12 }, (_, index) => {
      const summaryMonth = offsetMonth(month, -index);
      return summariesByMonth.get(summaryMonth) ?? {
        month: summaryMonth,
        daysPresent: 0,
        totalMinutes: 0,
      };
    });

    return NextResponse.json({
      month,
      today,
      todayAttendance,
      openAttendance,
      records,
      monthlySummaries,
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
      principal.gymTimezone ?? "UTC",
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
