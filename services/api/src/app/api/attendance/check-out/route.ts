import { NextResponse } from "next/server";
import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { assertAttendanceIdempotencyKey } from "@/lib/attendance";
import { requireAttendanceGym } from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";

async function checkOut(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const idempotencyKey = assertAttendanceIdempotencyKey(request.headers.get("Idempotency-Key"));
    const priorCheckout = await db.attendance.findFirst({
      where: { gymId, userId: principal.id, checkOutIdempotencyKey: idempotencyKey },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
    });
    if (priorCheckout) return NextResponse.json({ attendance: priorCheckout });

    const now = new Date();
    const attendance = await db.$transaction(async (transaction) => {
      const replay = await transaction.attendance.findFirst({
        where: { gymId, userId: principal.id, checkOutIdempotencyKey: idempotencyKey },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      });
      if (replay) return replay;
      const current = await transaction.attendance.findFirst({
        where: { gymId, userId: principal.id, checkedOutAt: null },
        orderBy: { checkedAt: "desc" },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true },
      });
      if (!current) throw new ApiError("No active check-in session was found.", 409);
      const durationMinutes = Math.max(
        0,
        Math.floor((now.getTime() - current.checkedAt.getTime()) / 60_000),
      );
      const updated = await transaction.attendance.updateMany({
        where: { id: current.id, gymId, userId: principal.id, checkedOutAt: null },
        data: {
          checkedOutAt: now,
          durationMinutes,
          checkOutIdempotencyKey: idempotencyKey,
        },
      });
      if (!updated.count) throw new ApiError("Attendance was already checked out.", 409);
      return {
        ...current,
        checkedOutAt: now,
        durationMinutes,
      };
    });
    return NextResponse.json({ attendance });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(checkOut);
