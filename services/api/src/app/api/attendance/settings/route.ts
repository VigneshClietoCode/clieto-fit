import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { getAttendanceSettings, requireAttendanceGym } from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";

const settingsSchema = z.object({
  staticQrEnabled: z.boolean().optional(),
  gpsValidationEnabled: z.boolean().optional(),
  gymLatitude: z.number().min(-90).max(90).nullable().optional(),
  gymLongitude: z.number().min(-180).max(180).nullable().optional(),
  allowedRadiusMeters: z.number().int().min(25).max(5000).optional(),
  checkoutEnabled: z.boolean().optional(),
  restrictExpiredMemberships: z.boolean().optional(),
  restrictSuspendedMemberships: z.boolean().optional(),
  restrictFrozenMemberships: z.boolean().optional(),
  allowMultipleVisits: z.boolean().optional(),
  manualAttendanceEnabled: z.boolean().optional(),
  attendanceNotificationsEnabled: z.boolean().optional(),
}).refine((settings) => Object.keys(settings).length > 0);

async function getSettings() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    return NextResponse.json({ settings: await getAttendanceSettings(gymId) });
  } catch (error) {
    return handleApiError(error);
  }
}

async function updateSettings(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const input = settingsSchema.parse(await readJson(request));
    const current = await getAttendanceSettings(gymId);
    const nextGpsEnabled = input.gpsValidationEnabled ?? current.gpsValidationEnabled;
    const nextLatitude = input.gymLatitude === undefined ? current.gymLatitude : input.gymLatitude;
    const nextLongitude = input.gymLongitude === undefined ? current.gymLongitude : input.gymLongitude;
    if (nextGpsEnabled && (nextLatitude === null || nextLongitude === null)) {
      throw new ApiError("Set both gym coordinates before enabling GPS verification.", 400);
    }
    const settings = await db.attendanceSettings.update({
      where: { gymId },
      data: input,
    });
    await db.auditLog.create({
      data: {
        actorId: principal.id,
        action: "attendance_settings.updated",
        entityType: "AttendanceSettings",
        entityId: settings.id,
      },
    });
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getSettings);
export const PUT = withDatabaseRoute(updateSettings);
