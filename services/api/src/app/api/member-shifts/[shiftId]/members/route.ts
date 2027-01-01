import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { canManageMemberShift } from "@/lib/shift-permissions";
import { assertMemberCanJoinActiveShift } from "@/lib/shift-assignment-guard";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ shiftId: string }> };
const assignmentSchema = z.object({ memberId: z.string().cuid() });

function requireGymId(gymId: string | null): string {
  if (!gymId) throw new ApiError("Gym access is required.", 403);
  return gymId;
}

async function findManageableMemberShift(
  shiftId: string,
  gymId: string,
  principal: Awaited<ReturnType<typeof requirePrincipal>>,
) {
  const shift = await db.memberShift.findFirst({
    where: { id: shiftId, gymId },
    select: { id: true, createdById: true, active: true },
  });
  if (!shift) throw new ApiError("Member shift not found in this gym.", 404);
  if (!canManageMemberShift(principal.role, principal.id, shift.createdById)) {
    throw new ApiError("You can only manage member shifts created by you.", 403);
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
    const shift = await findManageableMemberShift(shiftId, gymId, principal);
    if (!shift.active) throw new ApiError("Members can only be added to active shifts.", 409);

    try {
      const assignment = await db.$transaction(async (transaction) => {
        await assertMemberCanJoinActiveShift(transaction, gymId, memberId, {
          kind: "member",
          shiftId: shift.id,
        });
        return transaction.memberShiftAssignment.create({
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
    const shift = await findManageableMemberShift(shiftId, gymId, principal);
    const assignment = await db.memberShiftAssignment.findFirst({
      where: { shiftId: shift.id, memberId },
      select: { id: true },
    });
    if (!assignment) throw new ApiError("Member is not assigned to this shift.", 404);

    await db.memberShiftAssignment.delete({ where: { id: assignment.id } });
    return NextResponse.json({ removed: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withDatabaseRoute(assignMember);
export const DELETE = withDatabaseRoute(removeMember);
