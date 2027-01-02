import { z } from "zod";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { NextResponse } from "next/server";

const assignmentSchema = z.object({
  memberId: z.string().cuid(),
  trainerId: z.string().cuid().optional(),
});
const memberSchema = z.object({ memberId: z.string().cuid() });

async function listAssignments() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);

    const members = await db.user.findMany({
      where: {
        gymId: principal.gymId,
        role: "USER",
        ...(principal.role === "TRAINER"
          ? {
              OR: [
                { assignedTrainerId: principal.id },
                { assignedTrainerId: null, status: "ACTIVE" },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        memberCode: true,
        status: true,
        assignedTrainerId: true,
        createdAt: true,
        assignedTrainer: {
          select: { id: true, name: true, trainerCode: true, status: true },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      members,
      principalRole: principal.role,
      trainerId: principal.role === "TRAINER" ? principal.id : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function assignMember(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const input = assignmentSchema.parse(await readJson(request));
    if (principal.role === "TRAINER" && input.trainerId && input.trainerId !== principal.id) {
      throw new ApiError("You can only assign members to yourself.", 403);
    }

    const trainerId = principal.role === "TRAINER" ? principal.id : input.trainerId;
    if (!trainerId) throw new ApiError("Select a trainer for this member.", 400);
    const trainer = await db.user.findFirst({
      where: { id: trainerId, gymId: principal.gymId, role: "TRAINER", status: "ACTIVE" },
      select: { id: true },
    });
    if (!trainer) throw new ApiError("Active trainer not found in this gym.", 404);

    const assignment = await db.$transaction(async (transaction) => {
      const lockedMembers = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${input.memberId}
          AND "gymId" = ${principal.gymId}
          AND "role" = 'USER'
          AND "status" = 'ACTIVE'
        FOR UPDATE
      `;
      if (!lockedMembers.length) throw new ApiError("Active member not found in this gym.", 404);

      const member = await transaction.user.findUnique({
        where: { id: input.memberId },
        select: { assignedTrainerId: true },
      });
      if (!member) throw new ApiError("Active member not found in this gym.", 404);
      if (member.assignedTrainerId) {
        throw new ApiError(
          member.assignedTrainerId === trainerId
            ? "This member is already assigned to this trainer."
            : "This member is assigned to another trainer. Remove the current assignment first.",
          409,
        );
      }

      return transaction.user.update({
        where: { id: input.memberId },
        data: { assignedTrainerId: trainerId },
        select: {
          id: true,
          name: true,
          memberCode: true,
          status: true,
          assignedTrainerId: true,
          assignedTrainer: {
            select: { id: true, name: true, trainerCode: true, status: true },
          },
        },
      });
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

async function unassignMember(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const { memberId } = memberSchema.parse(await readJson(request));

    await db.$transaction(async (transaction) => {
      const lockedMembers = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${memberId}
          AND "gymId" = ${principal.gymId}
          AND "role" = 'USER'
        FOR UPDATE
      `;
      if (!lockedMembers.length) throw new ApiError("Member not found in this gym.", 404);

      const member = await transaction.user.findUnique({
        where: { id: memberId },
        select: { assignedTrainerId: true },
      });
      if (!member?.assignedTrainerId) {
        throw new ApiError("This member is not assigned to a trainer.", 404);
      }
      if (principal.role === "TRAINER" && member.assignedTrainerId !== principal.id) {
        throw new ApiError("You can only remove members assigned to you.", 403);
      }

      await transaction.user.update({
        where: { id: memberId },
        data: { assignedTrainerId: null },
        select: { id: true },
      });
    });

    return NextResponse.json({ removed: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(listAssignments);
export const POST = withDatabaseRoute(assignMember);
export const DELETE = withDatabaseRoute(unassignMember);
