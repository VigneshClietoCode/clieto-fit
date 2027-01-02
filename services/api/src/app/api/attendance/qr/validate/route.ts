import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { attendanceQrTokenHash } from "@/lib/attendance";
import { getAttendanceSettings, STATIC_QR_FEATURE } from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { requirePlatformFeature } from "@/lib/subscriptions";
import { gymLogoDeliveryUrl } from "@/lib/branding-storage";

const validationSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

async function validateQrCode(request: Request) {
  try {
    const input = validationSchema.parse(await readJson(request));
    const qrCode = await db.gymAttendanceQrCode.findUnique({
      where: { tokenHash: attendanceQrTokenHash(input.token) },
      select: {
        id: true,
        gymId: true,
        isActive: true,
        revokedAt: true,
        gym: { select: { id: true, name: true, logoUrl: true, timezone: true } },
      },
    });
    if (!qrCode) {
      throw new ApiError("This QR code is not recognized. Scan the current attendance QR code from your gym.", 404);
    }
    if (qrCode.revokedAt || !qrCode.isActive) {
      throw new ApiError("This QR code was disabled or replaced. Ask reception to display the current code.", 410);
    }
    await requirePlatformFeature(qrCode.gymId, STATIC_QR_FEATURE);
    const settings = await getAttendanceSettings(qrCode.gymId);
    if (!settings.staticQrEnabled) {
      throw new ApiError("QR attendance is currently unavailable for this gym.", 403);
    }
    return NextResponse.json({
      gym: {
        ...qrCode.gym,
        logoUrl: gymLogoDeliveryUrl(qrCode.gym.id, qrCode.gym.logoUrl),
      },
      gpsValidationEnabled: settings.gpsValidationEnabled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(validateQrCode);
