import { NextResponse } from "next/server";
import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import {
  createGymAttendanceQrCode,
  getAttendanceSettings,
  requireAttendanceGym,
  STATIC_QR_FEATURE,
} from "@/lib/attendance-api";
import { withDatabaseRoute } from "@/lib/db";
import { requirePlatformFeature } from "@/lib/subscriptions";

async function regenerateQrCode() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    await requirePlatformFeature(gymId, STATIC_QR_FEATURE);
    const settings = await getAttendanceSettings(gymId);
    if (!settings.staticQrEnabled) {
      throw new ApiError("QR attendance is disabled for this gym.", 403);
    }
    return NextResponse.json(
      { qrCode: await createGymAttendanceQrCode(gymId, principal.id) },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(regenerateQrCode);
