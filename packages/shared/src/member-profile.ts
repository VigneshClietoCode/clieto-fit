import { DEFAULT_TIME_ZONE } from "./timezone";

export const FITNESS_GOALS = [
  "WEIGHT_LOSS",
  "WEIGHT_GAIN",
  "MUSCLE_BUILDING",
  "STRENGTH_IMPROVEMENT",
  "GENERAL_FITNESS",
  "BODY_TONING",
  "FLEXIBILITY_MOBILITY",
  "ENDURANCE_IMPROVEMENT",
  "SPORTS_PERFORMANCE",
  "STRESS_MANAGEMENT",
] as const;

export type FitnessGoal = (typeof FITNESS_GOALS)[number];

export const PROFILE_SCREENING_STATUSES = [
  "NOT_COMPLETED",
  "COMPLETED_NO_FOLLOW_UP",
  "FOLLOW_UP_RECOMMENDED",
] as const;

export type ProfileScreeningStatus = (typeof PROFILE_SCREENING_STATUSES)[number];

export const DOCTOR_CLEARANCE_STATUSES = [
  "NOT_REQUIRED",
  "PENDING",
  "CLEARED",
] as const;

export type DoctorClearanceStatus = (typeof DOCTOR_CLEARANCE_STATUSES)[number];

export function latestAdultDateOfBirth(
  now: Date,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const year = Number(values.year) - 18;
  const month = Number(values.month);
  const day = Math.min(
    Number(values.day),
    new Date(Date.UTC(year, month, 0)).getUTCDate(),
  );
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isAdultDateOfBirth(
  value: string,
  now: Date,
  timeZone = DEFAULT_TIME_ZONE,
): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= latestAdultDateOfBirth(now, timeZone);
}

export const MEMBER_PROFILE_ONBOARDING_SECTIONS = [
  "PERSONAL INFORMATION",
  "ADDRESS INFORMATION",
  "EMERGENCY CONTACT",
  "HEALTH & MEDICAL",
  "FITNESS PROFILE",
  "FITNESS GOALS",
] as const;

export const MEMBER_PROFILE_DECLARATION_STEP_INDEX =
  MEMBER_PROFILE_ONBOARDING_SECTIONS.indexOf("FITNESS PROFILE");

export type MemberProfile = {
  memberId: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  profilePhotoUrl: string | null;
  bloodGroup: string | null;
  occupation: string | null;
  preferredLanguage: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  pinCode: string | null;
  country: string | null;
  emergencyContactName: string | null;
  emergencyRelationship: string | null;
  emergencyContactNumber: string | null;
  alternateContactNumber: string | null;
  existingMedicalConditions: string | null;
  previousInjuries: string | null;
  recentSurgeries: string | null;
  heartRelatedConditions: string | null;
  bloodPressureConditions: string | null;
  diabetes: string | null;
  breathingDifficulties: string | null;
  currentMedications: string | null;
  allergies: string | null;
  physicalLimitations: string | null;
  doctorClearanceStatus: DoctorClearanceStatus | null;
  screeningStatus: ProfileScreeningStatus;
  heightCm: number | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  bmi: number | null;
  bodyFatPercentage: number | null;
  muscleMassKg: number | null;
  waistMeasurementCm: number | null;
  fitnessExperienceLevel: string | null;
  currentActivityLevel: string | null;
  previousGymExperience: string | null;
  preferredWorkoutTime: string | null;
  dietaryPreference: string | null;
  fitnessGoals: FitnessGoal[];
};

export type MemberProfileResponse = {
  profile: MemberProfile;
  email: string;
  mobileNumber: string | null;
  profileComplete: boolean;
  onboardingStep: number;
  onboardingComplete: boolean;
};

export type GymAdminProfileResponse = {
  profile: MemberProfile;
  email: string;
  mobileNumber: string | null;
  onboardingComplete: boolean;
};

export type MemberProfileOnboardingFields = Partial<
  Omit<MemberProfile, "memberId" | "profilePhotoUrl" | "bmi">
> & {
  mobileNumber?: string;
};
