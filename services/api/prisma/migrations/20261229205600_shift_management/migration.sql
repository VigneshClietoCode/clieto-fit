CREATE TABLE "TrainerShift" (
  "id" TEXT NOT NULL,
  "gymId" TEXT NOT NULL,
  "trainerId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "scheduledDate" TEXT,
  "weekdays" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "notes" TEXT NOT NULL DEFAULT '',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrainerShift_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ShiftMember" (
  "id" TEXT NOT NULL,
  "shiftId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "assignedById" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShiftMember_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShiftMember_shiftId_memberId_key"
  ON "ShiftMember"("shiftId", "memberId");
CREATE INDEX "TrainerShift_gymId_trainerId_active_idx"
  ON "TrainerShift"("gymId", "trainerId", "active");
CREATE INDEX "TrainerShift_gymId_scheduledDate_idx"
  ON "TrainerShift"("gymId", "scheduledDate");
CREATE INDEX "ShiftMember_memberId_shiftId_idx"
  ON "ShiftMember"("memberId", "shiftId");

ALTER TABLE "TrainerShift"
  ADD CONSTRAINT "TrainerShift_gymId_fkey"
    FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "TrainerShift_trainerId_fkey"
    FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "TrainerShift_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ShiftMember"
  ADD CONSTRAINT "ShiftMember_shiftId_fkey"
    FOREIGN KEY ("shiftId") REFERENCES "TrainerShift"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ShiftMember_memberId_fkey"
    FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ShiftMember_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
