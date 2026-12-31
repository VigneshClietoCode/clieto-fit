import { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";
import {
  hasOtherActiveShiftAssignment,
  type ShiftAssignmentReference,
} from "@/lib/shifts";

type AssignmentTarget = ShiftAssignmentReference;

export async function assertMemberCanJoinActiveShift(
  transaction: Prisma.TransactionClient,
  gymId: string,
  memberId: string,
  target: AssignmentTarget,
): Promise<void> {
  const members = await transaction.$queryRaw<Array<{ id: string; status: string }>>`
    SELECT "id", "status"
    FROM "User"
    WHERE "id" = ${memberId} AND "gymId" = ${gymId} AND "role" = 'USER'
    FOR UPDATE
  `;
  if (!members[0] || members[0].status !== "ACTIVE") {
    throw new ApiError("Active member not found in this gym.", 404);
  }

  const assignments = await getActiveAssignments(transaction, gymId, memberId, target);
  if (hasOtherActiveShiftAssignment(assignments, target)) {
    throw new ApiError(
      "This member already has an active shift. Remove that assignment before assigning another.",
      409,
    );
  }
}

export async function assertShiftCanBeActivated(
  transaction: Prisma.TransactionClient,
  gymId: string,
  target: AssignmentTarget,
): Promise<void> {
  const assignments =
    target.kind === "trainer"
      ? await transaction.shiftMember.findMany({
          where: { shiftId: target.shiftId },
          select: { memberId: true },
        })
      : await transaction.memberShiftAssignment.findMany({
          where: { shiftId: target.shiftId },
          select: { memberId: true },
        });
  const memberIds = [...new Set(assignments.map((assignment) => assignment.memberId))].sort();
  if (!memberIds.length) return;

  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "User"
    WHERE "gymId" = ${gymId}
      AND "role" = 'USER'
      AND "id" IN (${Prisma.join(memberIds)})
    ORDER BY "id"
    FOR UPDATE
  `;

  const [trainerAssignments, memberShiftAssignments] = await Promise.all([
    target.kind === "trainer"
      ? transaction.shiftMember.findMany({
          where: {
            memberId: { in: memberIds },
            shift: { is: { active: true, gymId } },
          },
          select: { memberId: true, shiftId: true },
        })
      : Promise.resolve([] as Array<{ memberId: string; shiftId: string }>),
    transaction.memberShiftAssignment.findMany({
      where: {
        memberId: { in: memberIds },
        shift: { is: { active: true, gymId } },
      },
      select: { memberId: true, shiftId: true },
    }),
  ]);

  const activeAssignmentsByMember = new Map<string, ShiftAssignmentReference[]>();
  for (const assignment of trainerAssignments) {
    const current = activeAssignmentsByMember.get(assignment.memberId) ?? [];
    current.push({ kind: "trainer", shiftId: assignment.shiftId });
    activeAssignmentsByMember.set(assignment.memberId, current);
  }
  for (const assignment of memberShiftAssignments) {
    const current = activeAssignmentsByMember.get(assignment.memberId) ?? [];
    current.push({ kind: "member", shiftId: assignment.shiftId });
    activeAssignmentsByMember.set(assignment.memberId, current);
  }

  if (
    memberIds.some((memberId) =>
      hasOtherActiveShiftAssignment(activeAssignmentsByMember.get(memberId) ?? [], target),
    )
  ) {
    throw new ApiError(
      "Cannot activate this shift because one or more assigned members already have an active shift. Remove their current assignments first.",
      409,
    );
  }
}

async function getActiveAssignments(
  transaction: Prisma.TransactionClient,
  gymId: string,
  memberId: string,
  target: AssignmentTarget,
): Promise<ShiftAssignmentReference[]> {
  const [trainerAssignments, memberShiftAssignments] = await Promise.all([
    target.kind === "trainer"
      ? transaction.shiftMember.findMany({
          where: { memberId, shift: { is: { active: true, gymId } } },
          select: { shiftId: true },
        })
      : Promise.resolve([] as Array<{ shiftId: string }>),
    transaction.memberShiftAssignment.findMany({
      where: { memberId, shift: { is: { active: true, gymId } } },
      select: { shiftId: true },
    }),
  ]);
  return [
    ...trainerAssignments.map((assignment) => ({ kind: "trainer" as const, shiftId: assignment.shiftId })),
    ...memberShiftAssignments.map((assignment) => ({ kind: "member" as const, shiftId: assignment.shiftId })),
  ];
}
