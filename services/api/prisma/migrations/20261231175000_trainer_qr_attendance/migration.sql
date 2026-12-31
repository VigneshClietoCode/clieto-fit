ALTER TABLE "TrainerAttendance"
  ADD COLUMN "attendanceMethod" TEXT NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "qrCodeId" TEXT,
  ADD COLUMN "locationVerified" BOOLEAN,
  ADD COLUMN "distanceFromGymMeters" DOUBLE PRECISION,
  ADD COLUMN "locationAccuracyMeters" DOUBLE PRECISION,
  ADD COLUMN "checkInIdempotencyKey" TEXT;

CREATE UNIQUE INDEX "TrainerAttendance_checkInIdempotencyKey_key"
  ON "TrainerAttendance"("checkInIdempotencyKey");
CREATE INDEX "TrainerAttendance_qrCodeId_idx"
  ON "TrainerAttendance"("qrCodeId");

ALTER TABLE "TrainerAttendance"
  ADD CONSTRAINT "TrainerAttendance_qrCodeId_fkey"
  FOREIGN KEY ("qrCodeId") REFERENCES "GymAttendanceQrCode"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
