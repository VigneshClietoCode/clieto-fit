import { handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  ensureMemberProfile,
  memberProfileResponse,
  memberProfileUpdateSchema,
} from "@/lib/member-profile";
import { NextResponse } from "next/server";

async function getMemberProfile() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const { profile, user } = await ensureMemberProfile(principal.id);
    return NextResponse.json({ ...memberProfileResponse(profile, user) });
  } catch (error) {
    return handleApiError(error);
  }
}

async function updateMemberProfile(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const input = memberProfileUpdateSchema.parse(await readJson(request));
    const { profile: existing } = await ensureMemberProfile(principal.id);
    const {
      dateOfBirth,
      mobileNumber,
      firstName,
      lastName,
      ...profileFields
    } = input;
    const nextFirstName = firstName ?? existing.firstName;
    const nextLastName = lastName === undefined ? existing.lastName : lastName;
    const updated = await db.$transaction(async (transaction) => {
      const profile = await transaction.memberProfile.update({
        where: { userId: principal.id },
        data: {
          ...profileFields,
          firstName: nextFirstName,
          lastName: nextLastName,
          ...(dateOfBirth !== undefined
            ? { dateOfBirth: dateOfBirth ? new Date(`${dateOfBirth}T00:00:00.000Z`) : null }
            : {}),
        },
      });
      const updatedUser = await transaction.user.update({
        where: { id: principal.id },
        data: {
          name: [nextFirstName, nextLastName].filter(Boolean).join(" "),
          ...(mobileNumber !== undefined ? { phone: mobileNumber } : {}),
        },
        select: {
          id: true,
          email: true,
          phone: true,
          role: true,
          memberCode: true,
          trainerCode: true,
        },
      });
      return { profile, user: updatedUser };
    });
    return NextResponse.json(memberProfileResponse(updated.profile, updated.user));
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getMemberProfile);
export const PATCH = withDatabaseRoute(updateMemberProfile);
