import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { assertAttendanceIdempotencyKey } from "@/lib/attendance";
import {
  assertMemberMembershipEligibility,
  getAttendanceSettings,
  requireAttendanceGym,
} from "@/lib/attendance-api";
import { db, withDatabaseRoute } from "@/lib/db";
import { localDateForTimeZone } from "@/lib/policies";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";

const manualReasonSchema = z.string().trim().min(3).max(500);
const manualSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check-in"),
    memberId: z.string().cuid(),
    reason: manualReasonSchema.optional(),
  }),
  z.object({
    action: z.literal("check-out"),
    memberId: z.string().cuid(),
    reason: manualReasonSchema,
  }),
]);

async function recordManualAttendance(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireAttendanceGym(principal.gymId);
    const idempotencyKey = assertAttendanceIdempotencyKey(request.headers.get("Idempotency-Key"));
    const input = manualSchema.parse(await readJson(request));
    const settings = await getAttendanceSettings(gymId);
    if (input.action === "check-in" && !settings.manualAttendanceEnabled) {
      throw new ApiError("Manual attendance is disabled for this gym.", 403);
    }

    const existingRequest = await db.attendance.findFirst({
      where: {
        gymId,
        userId: input.memberId,
        ...(input.action === "check-in"
          ? { checkInIdempotencyKey: idempotencyKey }
          : { checkOutIdempotencyKey: idempotencyKey }),
      },
      select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
    });
    if (existingRequest) return NextResponse.json({ attendance: existingRequest });

    const member = await db.user.findFirst({
      where: {
        id: input.memberId,
        gymId,
        role: "USER",
        ...(input.action === "check-in" ? { status: "ACTIVE" } : {}),
      },
      select: { id: true },
    });
    if (!member) throw new ApiError("Member not found in this gym.", 404);
    const now = new Date();

    if (input.action === "check-in") {
      await assertMemberMembershipEligibility(gymId, member.id, settings, now);
      const attendance = await db.$transaction(async (transaction) => {
        const activeSettings = await transaction.attendanceSettings.findUnique({ where: { gymId } });
        if (!activeSettings?.manualAttendanceEnabled) {
          throw new ApiError("Manual attendance is disabled for this gym.", 403);
        }
        await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "User" WHERE "id" = ${member.id} AND "gymId" = ${gymId} FOR UPDATE
        `;
        const open = await transaction.attendance.findFirst({
          where: { gymId, userId: member.id, checkedOutAt: null },
          select: { id: true },
        });
        if (open) throw new ApiError("Member is already checked in.", 409);
        const localDate = localDateForTimeZone(now, principal.gymTimezone ?? DEFAULT_TIME_ZONE);
        if (!activeSettings.allowMultipleVisits || !activeSettings.checkoutEnabled) {
          const today = await transaction.attendance.findFirst({
            where: { gymId, userId: member.id, localDate },
            select: { id: true },
          });
          if (today) throw new ApiError("Attendance has already been recorded for today.", 409);
        }
        const created = await transaction.attendance.create({
          data: {
            gymId,
            userId: member.id,
            localDate,
            checkedAt: now,
            checkedOutAt: activeSettings.checkoutEnabled ? null : now,
            durationMinutes: activeSettings.checkoutEnabled ? null : 0,
            attendanceMethod: "MANUAL",
            checkInIdempotencyKey: idempotencyKey,
            recordedById: principal.id,
            remarks: input.reason ?? null,
          },
          select: { id: true, localDate: true, checkedAt: true, checkedOutAt: true, durationMinutes: true },
        });
        await transaction.auditLog.create({
          data: {
            actorId: principal.id,
            action: "attendance.manual_check_in",
            entityType: "Attendance",
            entityId: created.id,
          },
        });
        return created;
      });
      return NextResponse.json({ attendance }, { status: 201 });
    }

    const attendance = await db.$transaction(async (transaction) => {
      const current = await transaction.attendance.findFirst({
        where: { gymId, userId: member.id, checkedOutAt: null },
        orderBy: { checkedAt: "desc" },
        select: { id: true, localDate: true, checkedAt: true, remarks: true },
      });
      if (!current) throw new ApiError("No active check-in session was found.", 409);
      const durationMinutes = Math.max(0, Math.floor((now.getTime() - current.checkedAt.getTime()) / 60_000));
      const changed = await transaction.attendance.updateMany({
        where: { id: current.id, gymId, userId: member.id, checkedOutAt: null },
        data: {
          checkedOutAt: now,
          durationMinutes,
          checkOutIdempotencyKey: idempotencyKey,
          recordedById: principal.id,
          remarks: [current.remarks, input.reason].filter(Boolean).join("\n"),
        },
      });
      if (!changed.count) throw new ApiError("Attendance was already checked out.", 409);
      await transaction.auditLog.create({
        data: {
          actorId: principal.id,
          action: "attendance.manual_check_out",
          entityType: "Attendance",
          entityId: current.id,
        },
      });
      return { ...current, checkedOutAt: now, durationMinutes };
    });
    return NextResponse.json({ attendance });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(recordManualAttendance);
