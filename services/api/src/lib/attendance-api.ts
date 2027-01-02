import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import {
  attendanceQrTokenHash,
  createAttendanceQrToken,
  encryptAttendanceQrToken,
} from "@/lib/attendance";

export const STATIC_QR_FEATURE = "attendance.static_qr";

export const defaultAttendanceSettings = {
  staticQrEnabled: true,
  gpsValidationEnabled: false,
  gymLatitude: null,
  gymLongitude: null,
  allowedRadiusMeters: 100,
  checkoutEnabled: true,
  restrictExpiredMemberships: true,
  restrictSuspendedMemberships: true,
  restrictFrozenMemberships: true,
  allowMultipleVisits: true,
  manualAttendanceEnabled: true,
  attendanceNotificationsEnabled: false,
};

export async function recoverUniqueConstraintRace<T>(
  error: unknown,
  readExisting: () => Promise<T | null>,
): Promise<T> {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : undefined;
  if (code !== "P2002" && code !== "23505") throw error;

  const existing = await readExisting();
  if (existing) return existing;
  throw error;
}

export async function getAttendanceSettings(gymId: string) {
  try {
    return await db.attendanceSettings.upsert({
      where: { gymId },
      create: { gymId, ...defaultAttendanceSettings },
      update: {},
    });
  } catch (error) {
    return recoverUniqueConstraintRace(error, () =>
      db.attendanceSettings.findUnique({ where: { gymId } }),
    );
  }
}

export async function createGymAttendanceQrCode(gymId: string, actorId: string) {
  const token = createAttendanceQrToken();
  const now = new Date();
  const qrCode = await db.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Gym" WHERE "id" = ${gymId} FOR UPDATE
    `;
    await transaction.gymAttendanceQrCode.updateMany({
      where: { gymId, revokedAt: null },
      data: { isActive: false, revokedAt: now, revokedById: actorId },
    });
    const created = await transaction.gymAttendanceQrCode.create({
      data: {
        gymId,
        tokenHash: attendanceQrTokenHash(token),
        tokenCiphertext: encryptAttendanceQrToken(token),
        createdById: actorId,
      },
      select: {
        id: true,
        gymId: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
    });
    await transaction.auditLog.create({
      data: {
        actorId,
        action: "attendance_qr.generated",
        entityType: "GymAttendanceQrCode",
        entityId: created.id,
      },
    });
    return created;
  });
  return { ...qrCode, token };
}

export function requireAttendanceGym(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

export async function assertMemberMembershipEligibility(
  gymId: string,
  memberId: string,
  settings: {
    restrictExpiredMemberships: boolean;
    restrictSuspendedMemberships: boolean;
    restrictFrozenMemberships: boolean;
  },
  now: Date,
): Promise<void> {
  const subscriptions = await db.clientSubscription.findMany({
    where: { gymId, memberId },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      status: true,
      startAt: true,
      endAt: true,
      graceEndsAt: true,
      trialEndsAt: true,
    },
  });
  if (subscriptions.length === 0) return;

  const latest = subscriptions[0];
  if (latest.status === "FROZEN") {
    if (settings.restrictFrozenMemberships) {
      throw new ApiError("Your membership is currently frozen.", 403);
    }
    return;
  }
  if (latest.status === "SUSPENDED") {
    if (settings.restrictSuspendedMemberships) {
      throw new ApiError("Your membership is currently suspended. Please contact reception.", 403);
    }
    return;
  }

  const eligible =
    (!latest.startAt || latest.startAt <= now) &&
    ((latest.status === "TRIAL" && (!latest.trialEndsAt || latest.trialEndsAt >= now)) ||
      (latest.status === "GRACE_PERIOD" && Boolean(latest.graceEndsAt && latest.graceEndsAt >= now)) ||
      (latest.status === "ACTIVE" && (!latest.endAt || latest.endAt >= now)));
  if (eligible) return;
  if (settings.restrictExpiredMemberships) {
    throw new ApiError("Your membership has expired. Please renew your membership.", 403);
  }
}
