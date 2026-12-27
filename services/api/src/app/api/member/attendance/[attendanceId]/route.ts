import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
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
    const today = localDateForTimeZone(new Date(), principal.gymTimezone ?? DEFAULT_TIME_ZONE);
    const existing = await db.attendance.findFirst({
      where: { id: attendanceId, gymId, userId: principal.id },
      select: { id: true, localDate: true, checkedOutAt: true },
    });
    if (!existing) throw new ApiError("Attendance record not found.", 404);
    if (existing.localDate !== today) {
      throw new ApiError("You can only check out of today's attendance.", 400);
    }
    if (existing.checkedOutAt) {
      throw new ApiError("You have already checked out for this attendance.", 409);
    }

    const updated = await db.attendance.updateMany({
      where: { id: attendanceId, gymId, userId: principal.id, checkedOutAt: null },
      data: { checkedOutAt: new Date() },
    });
    if (!updated.count) {
      throw new ApiError("Attendance was already checked out.", 409);
    }

    const attendance = await db.attendance.findUniqueOrThrow({
      where: { id: attendanceId },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
    });
    return NextResponse.json({
      attendance: {
        id: attendance.id,
        localDate: attendance.localDate,
        checkedInAt: attendance.checkedAt,
        checkedOutAt: attendance.checkedOutAt,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(checkOutMember);
