import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { assertShiftCanBeActivated } from "@/lib/shift-assignment-guard";
import { shiftInclude, shiftSchema, shiftUpdateSchema } from "@/lib/shifts";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ shiftId: string }> };

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function updateShift(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireGymId(principal.gymId);
    const { shiftId } = await context.params;
    const existing = await db.trainerShift.findFirst({
      where: { id: shiftId, gymId },
    });
    if (!existing) throw new ApiError("Shift not found in this gym.", 404);

    const input = shiftUpdateSchema.parse(await readJson(request));
    const shiftFields = shiftSchema.parse({
      name: input.name ?? existing.name,
      trainerId: input.trainerId ?? existing.trainerId,
      startTime: input.startTime ?? existing.startTime,
      endTime: input.endTime ?? existing.endTime,
      scheduledDate: input.scheduledDate === undefined
        ? existing.scheduledDate
        : input.scheduledDate,
      weekdays: input.weekdays ?? existing.weekdays,
      notes: input.notes ?? existing.notes,
    });
    if (input.trainerId !== undefined || input.active === true) {
      const trainer = await db.user.findFirst({
        where: { id: shiftFields.trainerId, gymId, role: "TRAINER", status: "ACTIVE" },
        select: { id: true },
      });
      if (!trainer) throw new ApiError("Active trainer not found in this gym.", 404);
    }

    const shift = await db.$transaction(async (transaction) => {
      if (input.active === true && !existing.active) {
        await assertShiftCanBeActivated(transaction, gymId, {
          kind: "trainer",
          shiftId: existing.id,
        });
      }
      return transaction.trainerShift.update({
        where: { id: existing.id },
        data: { ...shiftFields, ...(input.active === undefined ? {} : { active: input.active }) },
        include: shiftInclude,
      });
    });
    return NextResponse.json({ shift });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(updateShift);
