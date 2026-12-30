import { handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  ensureMemberProfile,
  gymAdminProfileOnboardingSchema,
  memberProfileResponse,
} from "@/lib/member-profile";
import { NextResponse } from "next/server";

async function getAdminProfile() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    const { profile, user } = await ensureMemberProfile(principal.id);
    const response = memberProfileResponse(profile, user);
    return NextResponse.json({
      profile: response.profile,
      email: response.email,
      mobileNumber: response.mobileNumber,
      onboardingComplete: Boolean(profile.onboardingCompletedAt),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function completeAdminProfile(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER"]);
    const fields = gymAdminProfileOnboardingSchema.parse(await readJson(request));
    const { profile: existing } = await ensureMemberProfile(principal.id);

    const updated = await db.$transaction(async (transaction) => {
      const savedProfile = await transaction.memberProfile.update({
        where: { userId: principal.id },
        data: {
          firstName: fields.firstName,
          lastName: fields.lastName,
          dateOfBirth: new Date(`${fields.dateOfBirth}T00:00:00.000Z`),
          gender: fields.gender,
          bloodGroup: fields.bloodGroup,
          occupation: fields.occupation,
          preferredLanguage: fields.preferredLanguage,
          addressLine1: fields.addressLine1,
          addressLine2: fields.addressLine2,
          city: fields.city,
          state: fields.state,
          pinCode: fields.pinCode,
          country: fields.country,
          ...(existing.onboardingCompletedAt ? {} : { onboardingCompletedAt: new Date() }),
        },
      });

      const user = await transaction.user.update({
        where: { id: principal.id },
        data: {
          name: [fields.firstName, fields.lastName].filter(Boolean).join(" "),
          phone: fields.mobileNumber,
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
      return { profile: savedProfile, user };
    });

    const response = memberProfileResponse(updated.profile, updated.user);
    return NextResponse.json({
      profile: response.profile,
      email: response.email,
      mobileNumber: response.mobileNumber,
      onboardingComplete: Boolean(updated.profile.onboardingCompletedAt),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getAdminProfile);
export const PATCH = withDatabaseRoute(completeAdminProfile);
