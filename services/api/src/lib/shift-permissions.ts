import type { Role } from "@clieto-fit/shared/auth-types";

export function canManageShiftMembers(
  role: Role,
  principalId: string,
  trainerId: string,
): boolean {
  return role === "ADMIN" || (role === "TRAINER" && principalId === trainerId);
}

export function canManageMemberShift(
  role: Role,
  principalId: string,
  createdById: string,
): boolean {
  return role === "ADMIN" || (role === "TRAINER" && principalId === createdById);
}
