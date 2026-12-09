CREATE TABLE "MemberProfile" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT,
    "dateOfBirth" DATE,
    "gender" TEXT,
    "profilePhotoKey" TEXT,
    "bloodGroup" TEXT,
    "occupation" TEXT,
    "preferredLanguage" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "state" TEXT,
    "pinCode" TEXT,
    "country" TEXT,
    "emergencyContactName" TEXT,
    "emergencyRelationship" TEXT,
    "emergencyContactNumber" TEXT,
    "alternateContactNumber" TEXT,
    "existingMedicalConditions" TEXT,
    "previousInjuries" TEXT,
    "recentSurgeries" TEXT,
    "heartRelatedConditions" TEXT,
    "bloodPressureConditions" TEXT,
    "diabetes" TEXT,
    "breathingDifficulties" TEXT,
    "currentMedications" TEXT,
    "allergies" TEXT,
    "physicalLimitations" TEXT,
    "doctorClearanceStatus" TEXT,
    "screeningStatus" TEXT NOT NULL DEFAULT 'NOT_COMPLETED',
    "heightCm" DOUBLE PRECISION,
    "currentWeightKg" DOUBLE PRECISION,
    "targetWeightKg" DOUBLE PRECISION,
    "bodyFatPercentage" DOUBLE PRECISION,
    "muscleMassKg" DOUBLE PRECISION,
    "waistMeasurementCm" DOUBLE PRECISION,
    "fitnessExperienceLevel" TEXT,
    "currentActivityLevel" TEXT,
    "previousGymExperience" TEXT,
    "preferredWorkoutTime" TEXT,
    "dietaryPreference" TEXT,
    "fitnessGoals" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MemberProfile_memberId_key" ON "MemberProfile"("memberId");
CREATE UNIQUE INDEX "MemberProfile_userId_key" ON "MemberProfile"("userId");

ALTER TABLE "MemberProfile"
ADD CONSTRAINT "MemberProfile_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
