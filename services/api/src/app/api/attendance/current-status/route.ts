import { NextResponse } from "next/server";
import { handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { getAttendanceSettings, requireAttendanceGym } from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";

async function getCurrentStatus() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const today = localDateForTimeZone(new Date(), principal.gymTimezone ?? DEFAULT_TIME_ZONE);
    const [openAttendance, todayRecords, settings] = await Promise.all([
      db.attendance.findFirst({
        where: { gymId, userId: principal.id, checkedOutAt: null },
        orderBy: { checkedAt: "desc" },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      }),
      db.attendance.findMany({
        where: { gymId, userId: principal.id, localDate: today },
        orderBy: { checkedAt: "desc" },
        select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
      }),
      getAttendanceSettings(gymId),
    ]);
    return NextResponse.json({ today, openAttendance, todayRecords, checkoutEnabled: settings.checkoutEnabled });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getCurrentStatus);
