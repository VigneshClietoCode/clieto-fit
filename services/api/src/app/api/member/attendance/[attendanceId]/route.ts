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

async function checkOutMember(_request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireGymId(principal.gymId);
    const { attendanceId } = await context.params;
    const existing = await db.attendance.findFirst({
      where: { id: attendanceId, gymId, userId: principal.id },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
    });
    if (!existing) throw new ApiError("Attendance record not found.", 404);
    if (existing.checkedOutAt) {
      throw new ApiError("You have already checked out for this attendance.", 409);
    }

    const checkedOutAt = new Date();
    const durationMinutes = Math.max(
      0,
      Math.floor((checkedOutAt.getTime() - existing.checkedAt.getTime()) / 60_000),
    );
    const updated = await db.attendance.updateMany({
      where: { id: attendanceId, gymId, userId: principal.id, checkedOutAt: null },
      data: { checkedOutAt, durationMinutes },
    });
    if (!updated.count) {
      throw new ApiError("Attendance was already checked out.", 409);
    }

    const attendance = await db.attendance.findUniqueOrThrow({
      where: { id: attendanceId },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
    });
    return NextResponse.json({
      attendance: {
        id: attendance.id,
        localDate: attendance.localDate,
        checkedInAt: attendance.checkedAt,
        checkedOutAt: attendance.checkedOutAt,
        durationMinutes: attendance.durationMinutes,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(checkOutMember);
