import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { canManageShiftMembers } from "@/lib/shift-permissions";
import { assertMemberCanJoinActiveShift } from "@/lib/shift-assignment-guard";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ shiftId: string }> };
const assignmentSchema = z.object({ memberId: z.string().cuid() });

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function findManageableShift(
  shiftId: string,
  gymId: string,
  principal: Awaited<ReturnType<typeof requirePrincipal>>,
) {
  const shift = await db.trainerShift.findFirst({
    where: { id: shiftId, gymId },
    select: {
      id: true,
      trainerId: true,
      active: true,
      trainer: { select: { status: true } },
    },
  });
  if (!shift) throw new ApiError("Shift not found in this gym.", 404);
  if (!canManageShiftMembers(principal.role, principal.id, shift.trainerId)) {
    throw new ApiError("You can only manage members assigned to your own shifts.", 403);
  }
  return shift;
}

async function assignMember(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const { shiftId } = await context.params;
    const { memberId } = assignmentSchema.parse(await readJson(request));
    const shift = await findManageableShift(shiftId, gymId, principal);
    if (!shift.active) throw new ApiError("Members can only be added to active shifts.", 409);
    if (shift.trainer.status !== "ACTIVE") {
      throw new ApiError("The assigned trainer must be active to add members to this shift.", 409);
    }

    try {
      const assignment = await db.$transaction(async (transaction) => {
        await assertMemberCanJoinActiveShift(transaction, gymId, memberId, {
          kind: "trainer",
          shiftId: shift.id,
        });
        return transaction.shiftMember.create({
          data: { shiftId: shift.id, memberId, assignedById: principal.id },
          include: { member: { select: { id: true, name: true, memberCode: true, status: true } } },
        });
      });
      return NextResponse.json({ assignment }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ApiError("This member is already assigned to the shift.", 409);
      }
      throw error;
    }
  } catch (error) {
    return handleApiError(error);
  }
}

async function removeMember(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    const gymId = requireGymId(principal.gymId);
    const { shiftId } = await context.params;
    const { memberId } = assignmentSchema.parse(await readJson(request));
    const shift = await findManageableShift(shiftId, gymId, principal);
    const assignment = await db.shiftMember.findFirst({
      where: { shiftId: shift.id, memberId },
      select: { id: true },
    });
    if (!assignment) throw new ApiError("Member is not assigned to this shift.", 404);

    await db.shiftMember.delete({ where: { id: assignment.id } });
    return NextResponse.json({ removed: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(assignMember);
export const DELETE = withDatabaseRoute(removeMember);
