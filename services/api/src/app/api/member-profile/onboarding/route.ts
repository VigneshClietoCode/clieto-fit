import { z } from "zod";
import { handleApiError, readJson, requirePrincipal, requireRoles, ApiError } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  assertMemberDeclarationAccepted,
  ensureMemberProfile,
  memberProfileResponse,
  memberProfileUpdateSchema,
} from "@/lib/member-profile";
import { contactPhoneSchema } from "@/lib/validation";
import {
  MEMBER_PROFILE_DECLARATION_STEP_INDEX,
  MEMBER_PROFILE_ONBOARDING_SECTIONS,
  isAdultDateOfBirth,
} from "@clieto-fit/shared/member-profile";
import { NextResponse } from "next/server";

const onboardingStepRequestSchema = z.object({
  stepIndex: z.number().int().min(0).max(MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1),
  skip: z.boolean().optional().default(false),
  declarationAccepted: z.boolean().optional(),
  profile: z.record(z.string(), z.unknown()).optional().default({}),
});

const stepFields = [
  [
    "firstName",
    "lastName",
    "dateOfBirth",
    "gender",
    "mobileNumber",
    "bloodGroup",
    "occupation",
    "preferredLanguage",
  ],
  ["addressLine1", "addressLine2", "city", "state", "pinCode", "country"],
  [
    "emergencyContactName",
    "emergencyRelationship",
    "emergencyContactNumber",
    "alternateContactNumber",
  ],
  [
    "existingMedicalConditions",
    "previousInjuries",
    "recentSurgeries",
    "heartRelatedConditions",
    "bloodPressureConditions",
    "diabetes",
    "breathingDifficulties",
    "currentMedications",
    "allergies",
    "physicalLimitations",
    "doctorClearanceStatus",
    "screeningStatus",
  ],
  [
    "heightCm",
    "currentWeightKg",
    "targetWeightKg",
    "bodyFatPercentage",
    "muscleMassKg",
    "waistMeasurementCm",
    "fitnessExperienceLevel",
    "currentActivityLevel",
    "previousGymExperience",
    "preferredWorkoutTime",
    "dietaryPreference",
  ],
  ["fitnessGoals"],
] as const;

type MemberProfileUpdate = Partial<z.infer<typeof memberProfileUpdateSchema>>;

async function submitOnboardingStep(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER"]);
    const { stepIndex, skip, declarationAccepted, profile: rawFields } =
      onboardingStepRequestSchema.parse(await readJson(request));
    const isFinalStep = stepIndex === MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1;
    const requiresDeclaration = stepIndex === MEMBER_PROFILE_DECLARATION_STEP_INDEX;
    const allowedFields = stepFields[stepIndex];
    const submittedFields = Object.keys(rawFields);
    const allowedFieldSet: ReadonlySet<string> = new Set(allowedFields);
    if (submittedFields.some((field) => !allowedFieldSet.has(field))) {
      throw new ApiError("This field does not belong to the current onboarding section.", 400);
    }
    if (skip && submittedFields.length > 0) {
      throw new ApiError("Skip a section without submitting its fields.", 400);
    }
    if (stepIndex === 0 && skip) {
      throw new ApiError("Complete the required personal information to continue.", 400);
    }
    if (requiresDeclaration && skip) {
      throw new ApiError("Accept the member declaration to continue.", 400);
    }
    if (isFinalStep && skip) {
      throw new ApiError("Select at least one fitness goal to continue.", 400);
    }
    if (
      !requiresDeclaration &&
      declarationAccepted !== undefined
    ) {
      throw new ApiError("The declaration can only be accepted in the fitness profile section.", 400);
    }
    const fields: MemberProfileUpdate = submittedFields.length
      ? memberProfileUpdateSchema.parse(rawFields)
      : {};
    const { profile: existing, user } = await ensureMemberProfile(principal.id);
    if (existing.onboardingCompletedAt || existing.onboardingStep >= MEMBER_PROFILE_ONBOARDING_SECTIONS.length) {
      throw new ApiError("Member onboarding is already complete.", 409);
    }
    if (existing.onboardingStep !== stepIndex) {
      throw new ApiError("This onboarding section has already been completed or is not current.", 409);
    }

    const {
      dateOfBirth,
      mobileNumber,
      firstName,
      lastName,
      ...profileFields
    } = fields;
    const nextFirstName = firstName ?? existing.firstName;
    const nextLastName = lastName === undefined ? existing.lastName : lastName;
    const nextMobileNumber = mobileNumber ?? user.phone;
    const nextDateOfBirth = dateOfBirth === undefined
      ? existing.dateOfBirth
      : dateOfBirth
        ? new Date(`${dateOfBirth}T00:00:00.000Z`)
        : null;

    if (
      stepIndex === 0 &&
      nextDateOfBirth &&
      !isAdultDateOfBirth(nextDateOfBirth.toISOString().slice(0, 10), new Date())
    ) {
      throw new ApiError("Date of birth must indicate an age of at least 18 years.", 400);
    }
    if (
      stepIndex === 0 &&
      (!nextFirstName.trim() ||
        !nextDateOfBirth ||
        !nextMobileNumber ||
        !contactPhoneSchema.safeParse(nextMobileNumber).success)
    ) {
      throw new ApiError("Enter your first name, date of birth, and a valid mobile number to continue.", 400);
    }
    if (
      isFinalStep &&
      (!fields.fitnessGoals || fields.fitnessGoals.length === 0)
    ) {
      throw new ApiError("Select at least one fitness goal to continue.", 400);
    }
    if (requiresDeclaration) assertMemberDeclarationAccepted(declarationAccepted);

    const updated = await db.$transaction(async (transaction) => {
      const saved = await transaction.memberProfile.updateMany({
        where: {
          userId: principal.id,
          onboardingStep: stepIndex,
          onboardingCompletedAt: null,
        },
        data: {
          ...profileFields,
          ...(stepIndex === 0
            ? {
                firstName: nextFirstName,
                lastName: nextLastName,
                dateOfBirth: nextDateOfBirth,
              }
            : {}),
          onboardingStep: stepIndex + 1,
          ...(isFinalStep
            ? {
                onboardingCompletedAt: new Date(),
              }
            : {}),
        },
      });
      if (saved.count !== 1) {
        throw new ApiError("This onboarding section has already been completed or is not current.", 409);
      }

      const savedProfile = await transaction.memberProfile.findUniqueOrThrow({
        where: { userId: principal.id },
      });
      const savedUser = stepIndex === 0
        ? await transaction.user.update({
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
          })
        : user;
      return { profile: savedProfile, user: savedUser };
    });

    return NextResponse.json(memberProfileResponse(updated.profile, updated.user));
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withDatabaseRoute(submitOnboardingStep);
