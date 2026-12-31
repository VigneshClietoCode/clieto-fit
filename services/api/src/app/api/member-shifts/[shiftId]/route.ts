import {
  ApiError,
  handleApiError,
  readJson,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { canManageMemberShift } from "@/lib/shift-permissions";
import { assertShiftCanBeActivated } from "@/lib/shift-assignment-guard";
import { memberShiftInclude, memberShiftUpdateSchema } from "@/lib/shifts";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ shiftId: string }> };

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function updateMemberShift(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const { shiftId } = await context.params;
    const current = await db.memberShift.findFirst({
      where: { id: shiftId, gymId },
      select: { id: true, createdById: true, active: true },
    });
    if (!current) throw new ApiError("Member shift not found in this gym.", 404);
    if (!canManageMemberShift(principal.role, principal.id, current.createdById)) {
      throw new ApiError("You can only manage member shifts created by you.", 403);
    }

    const input = memberShiftUpdateSchema.parse(await readJson(request));
    const shift = await db.$transaction(async (transaction) => {
      if (input.active === true && !current.active) {
        await assertShiftCanBeActivated(transaction, gymId, {
          kind: "member",
          shiftId: current.id,
        });
      }
      return transaction.memberShift.update({
        where: { id: current.id },
        data: input,
        include: memberShiftInclude,
      });
    });
    return NextResponse.json({ shift });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(updateMemberShift);
