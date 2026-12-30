import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { shiftInclude, shiftListScope, shiftSchema } from "@/lib/shifts";
import { NextResponse } from "next/server";

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function listShifts() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER", "USER"]);
    const gymId = requireGymId(principal.gymId);
    const isMember = principal.role === "USER";
    const shifts = await db.trainerShift.findMany({
      where: {
        gymId,
        ...shiftListScope(principal.role, principal.id),
      },
      include: isMember
        ? {
            trainer: { select: { id: true, name: true, trainerCode: true, status: true } },
            assignments: {
              where: { memberId: principal.id },
              select: { id: true, assignedAt: true },
            },
          }
        : shiftInclude,
      orderBy: [{ active: "desc" }, { startTime: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({ shifts });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createShift(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    const gymId = requireGymId(principal.gymId);
    const input = shiftSchema.parse(await readJson(request));
    const trainer = await db.user.findFirst({
      where: { id: input.trainerId, gymId, role: "TRAINER", status: "ACTIVE" },
      select: { id: true },
    });
    if (!trainer) throw new ApiError("Active trainer not found in this gym.", 404);

    const shift = await db.trainerShift.create({
      data: {
        ...input,
        scheduledDate: input.scheduledDate ?? null,
        gymId,
        createdById: principal.id,
      },
      include: shiftInclude,
    });
    return NextResponse.json({ shift }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(listShifts);
export const POST = withDatabaseRoute(createShift);
