ALTER TABLE "Attendance"
  DROP CONSTRAINT IF EXISTS "Attendance_gymId_userId_localDate_key",
  ADD COLUMN "attendanceMethod" TEXT NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "qrCodeId" TEXT,
  ADD COLUMN "locationVerified" BOOLEAN,
  ADD COLUMN "distanceFromGymMeters" DOUBLE PRECISION,
  ADD COLUMN "locationAccuracyMeters" DOUBLE PRECISION,
  ADD COLUMN "durationMinutes" INTEGER,
  ADD COLUMN "remarks" TEXT,
  ADD COLUMN "recordedById" TEXT,
  ADD COLUMN "checkInIdempotencyKey" TEXT,
  ADD COLUMN "checkOutIdempotencyKey" TEXT;
DROP INDEX IF EXISTS "Attendance_gymId_userId_localDate_key";

CREATE UNIQUE INDEX "Attendance_checkInIdempotencyKey_key"
  ON "Attendance"("checkInIdempotencyKey");
CREATE UNIQUE INDEX "Attendance_checkOutIdempotencyKey_key"
  ON "Attendance"("checkOutIdempotencyKey");
CREATE UNIQUE INDEX "Attendance_one_open_session_per_day"
  ON "Attendance"("gymId", "userId", "localDate")
  WHERE "checkedOutAt" IS NULL;
CREATE INDEX "Attendance_gymId_userId_localDate_idx"
  ON "Attendance"("gymId", "userId", "localDate");

CREATE TABLE "AttendanceSettings" (
  "id" TEXT NOT NULL,
  "gymId" TEXT NOT NULL,
  "staticQrEnabled" BOOLEAN NOT NULL DEFAULT true,
  "gpsValidationEnabled" BOOLEAN NOT NULL DEFAULT false,
  "gymLatitude" DOUBLE PRECISION,
  "gymLongitude" DOUBLE PRECISION,
  "allowedRadiusMeters" INTEGER NOT NULL DEFAULT 100,
  "checkoutEnabled" BOOLEAN NOT NULL DEFAULT true,
  "restrictExpiredMemberships" BOOLEAN NOT NULL DEFAULT true,
  "restrictSuspendedMemberships" BOOLEAN NOT NULL DEFAULT true,
  "restrictFrozenMemberships" BOOLEAN NOT NULL DEFAULT true,
  "allowMultipleVisits" BOOLEAN NOT NULL DEFAULT true,
  "manualAttendanceEnabled" BOOLEAN NOT NULL DEFAULT true,
  "attendanceNotificationsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AttendanceSettings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AttendanceSettings_gymId_key" ON "AttendanceSettings"("gymId");
ALTER TABLE "AttendanceSettings"
  ADD CONSTRAINT "AttendanceSettings_gymId_fkey"
  FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "GymAttendanceQrCode" (
  "id" TEXT NOT NULL,
  "gymId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "tokenCiphertext" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "lastUsedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "revokedById" TEXT,
  CONSTRAINT "GymAttendanceQrCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GymAttendanceQrCode_tokenHash_key"
  ON "GymAttendanceQrCode"("tokenHash");
CREATE UNIQUE INDEX "GymAttendanceQrCode_one_active_per_gym"
  ON "GymAttendanceQrCode"("gymId")
  WHERE "isActive" = true AND "revokedAt" IS NULL;
CREATE INDEX "GymAttendanceQrCode_gymId_createdAt_idx"
  ON "GymAttendanceQrCode"("gymId", "createdAt");
CREATE INDEX "GymAttendanceQrCode_gymId_isActive_idx"
  ON "GymAttendanceQrCode"("gymId", "isActive");
ALTER TABLE "GymAttendanceQrCode"
  ADD CONSTRAINT "GymAttendanceQrCode_gymId_fkey"
  FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "GymAttendanceQrCode_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "GymAttendanceQrCode_revokedById_fkey"
  FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Attendance"
  ADD CONSTRAINT "Attendance_qrCodeId_fkey"
  FOREIGN KEY ("qrCodeId") REFERENCES "GymAttendanceQrCode"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Attendance_recordedById_fkey"
  FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
