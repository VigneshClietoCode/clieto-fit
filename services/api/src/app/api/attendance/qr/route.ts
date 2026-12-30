import { NextResponse } from "next/server";
import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { decryptAttendanceQrToken } from "@/lib/attendance";
import {
  createGymAttendanceQrCode,
  getAttendanceSettings,
  requireAttendanceGym,
  STATIC_QR_FEATURE,
} from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { requirePlatformFeature } from "@/lib/subscriptions";

async function getQrCodes() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const [settings, qrCodes] = await Promise.all([
      getAttendanceSettings(gymId),
      db.gymAttendanceQrCode.findMany({
        where: { gymId },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { createdBy: { select: { name: true } } },
      }),
    ]);
    return NextResponse.json({
      settings,
      qrCodes: qrCodes.map((qrCode) => ({
        id: qrCode.id,
        isActive: qrCode.isActive,
        createdAt: qrCode.createdAt,
        lastUsedAt: qrCode.lastUsedAt,
        revokedAt: qrCode.revokedAt,
        createdBy: qrCode.createdBy.name,
        token: qrCode.revokedAt || !qrCode.isActive
          ? null
          : decryptAttendanceQrToken(qrCode.tokenCiphertext),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function generateQrCode() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    await requirePlatformFeature(gymId, STATIC_QR_FEATURE);
    const settings = await getAttendanceSettings(gymId);
    if (!settings.staticQrEnabled) {
      throw new ApiError("QR attendance is disabled for this gym.", 403);
    }
    const qrCode = await createGymAttendanceQrCode(gymId, principal.id);
    return NextResponse.json({ qrCode }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getQrCodes);
export const POST = withDatabaseRoute(generateQrCode);

