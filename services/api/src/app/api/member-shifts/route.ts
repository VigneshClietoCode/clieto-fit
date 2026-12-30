import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  memberShiftInclude,
  memberShiftListScope,
  memberShiftSchema,
} from "@/lib/shifts";
import { NextResponse } from "next/server";

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function listMemberShifts() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER", "USER"]);
    const gymId = requireGymId(principal.gymId);
    const isMember = principal.role === "USER";
    const shifts = await db.memberShift.findMany({
      where: {
        gymId,
        ...memberShiftListScope(principal.role, principal.id),
      },
      include: isMember
        ? {
            createdBy: { select: { id: true, name: true, role: true } },
            assignments: {
              where: { memberId: principal.id },
              select: { id: true, assignedAt: true },
            },
          }
        : memberShiftInclude,
      orderBy: [{ active: "desc" }, { startTime: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({ shifts });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createMemberShift(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const input = memberShiftSchema.parse(await readJson(request));
    const shift = await db.memberShift.create({
      data: {
        ...input,
        scheduledDate: input.scheduledDate ?? null,
        gymId,
        createdById: principal.id,
      },
      include: memberShiftInclude,
    });
    return NextResponse.json({ shift }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(listMemberShifts);
export const POST = withDatabaseRoute(createMemberShift);
