import type { MemberProfile as ProfileRecord } from "@prisma/client";
import {
  DOCTOR_CLEARANCE_STATUSES,
  FITNESS_GOALS,
  MEMBER_PROFILE_ONBOARDING_SECTIONS,
  PROFILE_SCREENING_STATUSES,
  isAdultDateOfBirth,
  type DoctorClearanceStatus,
  type FitnessGoal,
  type MemberProfileResponse,
  type ProfileScreeningStatus,
} from "@clieto-fit/shared/member-profile";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { z } from "zod";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { localDateForTimeZone } from "@/lib/policies";
import { contactPhoneSchema } from "@/lib/validation";

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional().transform((value) =>
    value === undefined ? undefined : value || null,
  );

function isValidDateOfBirth(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= localDateForTimeZone(new Date(), DEFAULT_TIME_ZONE);
}

const adultDateOfBirthSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date of birth.")
  .refine(isValidDateOfBirth, "Date of birth cannot be in the future.")
  .refine(
    (value) => isAdultDateOfBirth(value, new Date(), DEFAULT_TIME_ZONE),
    "Date of birth must indicate an age of at least 18 years.",
  );

const dateOfBirthSchema = adultDateOfBirthSchema.nullable().optional();
const requiredDateOfBirthSchema = adultDateOfBirthSchema;

const optionalMeasurement = (max: number) =>
  z.number().finite().positive().max(max).nullable().optional();

export const memberProfileUpdateSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: optionalText(100),
  dateOfBirth: dateOfBirthSchema,
  gender: z.enum(["FEMALE", "MALE", "NON_BINARY", "OTHER", "PREFER_NOT_TO_SAY"]).nullable().optional(),
  mobileNumber: contactPhoneSchema.optional(),
  bloodGroup: optionalText(8),
  occupation: optionalText(100),
  preferredLanguage: optionalText(80),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  pinCode: optionalText(20),
  country: optionalText(100),
  emergencyContactName: optionalText(100),
  emergencyRelationship: optionalText(80),
  emergencyContactNumber: contactPhoneSchema.nullable().optional(),
  alternateContactNumber: contactPhoneSchema.nullable().optional(),
  existingMedicalConditions: optionalText(4000),
  previousInjuries: optionalText(4000),
  recentSurgeries: optionalText(4000),
  heartRelatedConditions: optionalText(4000),
  bloodPressureConditions: optionalText(4000),
  diabetes: optionalText(4000),
  breathingDifficulties: optionalText(4000),
  currentMedications: optionalText(4000),
  allergies: optionalText(4000),
  physicalLimitations: optionalText(4000),
  doctorClearanceStatus: z.enum(DOCTOR_CLEARANCE_STATUSES).nullable().optional(),
  screeningStatus: z.enum(PROFILE_SCREENING_STATUSES).optional(),
  heightCm: optionalMeasurement(300),
  currentWeightKg: optionalMeasurement(1000),
  targetWeightKg: optionalMeasurement(1000),
  bodyFatPercentage: z.number().finite().min(0).max(100).nullable().optional(),
  muscleMassKg: optionalMeasurement(1000),
  waistMeasurementCm: optionalMeasurement(500),
  fitnessExperienceLevel: optionalText(80),
  currentActivityLevel: optionalText(80),
  previousGymExperience: optionalText(2000),
  preferredWorkoutTime: optionalText(80),
  dietaryPreference: optionalText(200),
  fitnessGoals: z.array(z.enum(FITNESS_GOALS)).min(1).max(FITNESS_GOALS.length).optional(),
}).refine((value) => Object.keys(value).length > 0, {
  message: "Update at least one profile field.",
});

const requiredProfileText = (max: number) => z.string().trim().min(1).max(max);

export const gymAdminProfileOnboardingSchema = z.object({
  firstName: requiredProfileText(100),
  lastName: optionalText(100),
  dateOfBirth: requiredDateOfBirthSchema,
  gender: z.enum(["FEMALE", "MALE", "NON_BINARY", "OTHER", "PREFER_NOT_TO_SAY"]),
  mobileNumber: contactPhoneSchema,
  bloodGroup: requiredProfileText(8),
  occupation: optionalText(100),
  preferredLanguage: optionalText(80),
  addressLine1: requiredProfileText(200),
  addressLine2: optionalText(200),
  city: requiredProfileText(100),
  state: requiredProfileText(100),
  pinCode: requiredProfileText(20),
  country: requiredProfileText(100),
});

const fitnessGoalSet: ReadonlySet<string> = new Set(FITNESS_GOALS);
const doctorClearanceStatusSet: ReadonlySet<string> = new Set(DOCTOR_CLEARANCE_STATUSES);
const screeningStatusSet: ReadonlySet<string> = new Set(PROFILE_SCREENING_STATUSES);

function isFitnessGoal(value: string): value is FitnessGoal {
  return fitnessGoalSet.has(value);
}

function isDoctorClearanceStatus(value: string | null): value is DoctorClearanceStatus {
  return value !== null && doctorClearanceStatusSet.has(value);
}

function isScreeningStatus(value: string): value is ProfileScreeningStatus {
  return screeningStatusSet.has(value);
}

export async function ensureMemberProfile(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      role: true,
      gymId: true,
      memberCode: true,
      trainerCode: true,
    },
  });
  if (!user || !["USER", "ADMIN", "TRAINER"].includes(user.role)) {
    throw new ApiError("Profile account not found.", 404);
  }
  if (user.role === "USER" && !user.memberCode) {
    throw new ApiError("Member ID is not assigned to this account.", 409);
  }

  const [firstName, ...lastNameParts] = user.name.trim().split(/\s+/);
  const memberId = user.role === "USER" ? user.memberCode : undefined;
  const profile = await db.memberProfile.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      ...(memberId ? { memberId } : {}),
      firstName: firstName || "Member",
      lastName: lastNameParts.join(" ") || null,
    },
  });
  return { profile, user };
}

export function memberProfileResponse(
  profile: ProfileRecord,
  user: {
    id: string;
    email: string;
    phone: string | null;
    role?: string;
    memberCode?: string | null;
    trainerCode?: string | null;
  },
  photoUserId?: string,
): MemberProfileResponse {
  const heightInMeters = profile.heightCm ? profile.heightCm / 100 : null;
  const bmi = heightInMeters && profile.currentWeightKg
    ? Number((profile.currentWeightKg / (heightInMeters * heightInMeters)).toFixed(1))
    : null;
  const accountId = user.role === "USER"
    ? user.memberCode
    : user.role === "TRAINER"
      ? user.trainerCode
      : null;
  return {
    profile: {
      memberId: accountId ?? profile.memberId,
      firstName: profile.firstName,
      lastName: profile.lastName,
      dateOfBirth: profile.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      gender: profile.gender,
      profilePhotoUrl: profile.profilePhotoKey
        ? photoUserId
          ? `/api/member-profile/photo?userId=${encodeURIComponent(photoUserId)}`
          : "/api/member-profile/photo"
        : null,
      bloodGroup: profile.bloodGroup,
      occupation: profile.occupation,
      preferredLanguage: profile.preferredLanguage,
      addressLine1: profile.addressLine1,
      addressLine2: profile.addressLine2,
      city: profile.city,
      state: profile.state,
      pinCode: profile.pinCode,
      country: profile.country,
      emergencyContactName: profile.emergencyContactName,
      emergencyRelationship: profile.emergencyRelationship,
      emergencyContactNumber: profile.emergencyContactNumber,
      alternateContactNumber: profile.alternateContactNumber,
      existingMedicalConditions: profile.existingMedicalConditions,
      previousInjuries: profile.previousInjuries,
      recentSurgeries: profile.recentSurgeries,
      heartRelatedConditions: profile.heartRelatedConditions,
      bloodPressureConditions: profile.bloodPressureConditions,
      diabetes: profile.diabetes,
      breathingDifficulties: profile.breathingDifficulties,
      currentMedications: profile.currentMedications,
      allergies: profile.allergies,
      physicalLimitations: profile.physicalLimitations,
      doctorClearanceStatus: isDoctorClearanceStatus(profile.doctorClearanceStatus)
        ? profile.doctorClearanceStatus
        : null,
      screeningStatus: isScreeningStatus(profile.screeningStatus)
        ? profile.screeningStatus
        : "NOT_COMPLETED",
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      bmi,
      bodyFatPercentage: profile.bodyFatPercentage,
      muscleMassKg: profile.muscleMassKg,
      waistMeasurementCm: profile.waistMeasurementCm,
      fitnessExperienceLevel: profile.fitnessExperienceLevel,
      currentActivityLevel: profile.currentActivityLevel,
      previousGymExperience: profile.previousGymExperience,
      preferredWorkoutTime: profile.preferredWorkoutTime,
      dietaryPreference: profile.dietaryPreference,
      fitnessGoals: profile.fitnessGoals.filter(isFitnessGoal),
    },
    email: user.email,
    mobileNumber: user.phone,
    profileComplete: isMemberProfileComplete(profile, user.phone),
    onboardingStep: profile.onboardingCompletedAt
      ? MEMBER_PROFILE_ONBOARDING_SECTIONS.length
      : Math.max(
          0,
          Math.min(profile.onboardingStep, MEMBER_PROFILE_ONBOARDING_SECTIONS.length),
        ),
    onboardingComplete: Boolean(profile.onboardingCompletedAt),
  };
}

export function assertMemberDeclarationAccepted(accepted: boolean | undefined): void {
  if (accepted !== true) {
    throw new ApiError("Accept the member declaration to continue.", 400);
  }
}

export function isMemberProfileComplete(
  profile: Pick<ProfileRecord, "firstName" | "dateOfBirth" | "fitnessGoals">,
  phone: string | null,
): boolean {
  return Boolean(
    profile.firstName.trim() &&
    profile.dateOfBirth &&
    profile.fitnessGoals.length > 0 &&
    phone &&
    contactPhoneSchema.safeParse(phone).success,
  );
}
