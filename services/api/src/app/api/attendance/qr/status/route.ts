import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { requireAttendanceGym, getAttendanceSettings, STATIC_QR_FEATURE } from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { requirePlatformFeature } from "@/lib/subscriptions";

const statusSchema = z.object({
  qrCodeId: z.string().cuid(),
  isActive: z.boolean(),
});

async function updateQrStatus(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const input = statusSchema.parse(await readJson(request));
    if (input.isActive) await requirePlatformFeature(gymId, STATIC_QR_FEATURE);
    if (input.isActive && !(await getAttendanceSettings(gymId)).staticQrEnabled) {
      throw new ApiError("QR attendance is disabled for this gym.", 403);
    }
    const updated = await db.gymAttendanceQrCode.updateMany({
      where: { id: input.qrCodeId, gymId, revokedAt: null },
      data: { isActive: input.isActive },
    });
    if (!updated.count) throw new ApiError("QR code not found or already revoked.", 404);
    await db.auditLog.create({
      data: {
        actorId: principal.id,
        action: input.isActive ? "attendance_qr.enabled" : "attendance_qr.disabled",
        entityType: "GymAttendanceQrCode",
        entityId: input.qrCodeId,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(updateQrStatus);
