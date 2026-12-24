import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ attendanceId: string }> };

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function checkOutTrainer(_request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const { attendanceId } = await context.params;
    const existing = await db.trainerAttendance.findFirst({
      where: { id: attendanceId, gymId, trainerId: principal.id },
      select: { id: true, checkedOutAt: true },
    });
    if (!existing) throw new ApiError("Attendance record not found.", 404);
    if (existing.checkedOutAt) {
      throw new ApiError("You have already checked out for this attendance.", 409);
    }

    const updated = await db.trainerAttendance.updateMany({
      where: {
        id: attendanceId,
        gymId,
        trainerId: principal.id,
        checkedOutAt: null,
      },
      data: { checkedOutAt: new Date() },
    });
    if (!updated.count) {
      throw new ApiError("Attendance was already checked out.", 409);
    }

    const attendance = await db.trainerAttendance.findUniqueOrThrow({
      where: { id: attendanceId },
      select: { id: true, localDate: true, checkedInAt: true, checkedOutAt: true },
    });
    return NextResponse.json({ attendance });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(checkOutTrainer);
