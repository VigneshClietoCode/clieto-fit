CREATE TABLE "TrainerAttendance" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "trainerId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedOutAt" TIMESTAMP(3),

    CONSTRAINT "TrainerAttendance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrainerAttendance_gymId_trainerId_localDate_key"
ON "TrainerAttendance"("gymId", "trainerId", "localDate");

CREATE INDEX "TrainerAttendance_gymId_localDate_idx"
ON "TrainerAttendance"("gymId", "localDate");

CREATE INDEX "TrainerAttendance_trainerId_localDate_idx"
ON "TrainerAttendance"("trainerId", "localDate");

ALTER TABLE "TrainerAttendance"
ADD CONSTRAINT "TrainerAttendance_gymId_fkey"
FOREIGN KEY ("gymId") REFERENCES "Gym"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrainerAttendance"
ADD CONSTRAINT "TrainerAttendance_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
