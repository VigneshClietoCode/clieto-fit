CREATE TABLE "MemberShift" (
  "id" TEXT NOT NULL,
  "gymId" TEXT NOT NULL,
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
  CONSTRAINT "MemberShift_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MemberShiftAssignment" (
  "id" TEXT NOT NULL,
  "shiftId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "assignedById" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberShiftAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MemberShiftAssignment_shiftId_memberId_key"
  ON "MemberShiftAssignment"("shiftId", "memberId");
CREATE INDEX "MemberShift_gymId_createdById_active_idx"
  ON "MemberShift"("gymId", "createdById", "active");
CREATE INDEX "MemberShift_gymId_scheduledDate_idx"
  ON "MemberShift"("gymId", "scheduledDate");
CREATE INDEX "MemberShiftAssignment_memberId_shiftId_idx"
  ON "MemberShiftAssignment"("memberId", "shiftId");

ALTER TABLE "MemberShift"
  ADD CONSTRAINT "MemberShift_gymId_fkey"
    FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "MemberShift_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MemberShiftAssignment"
  ADD CONSTRAINT "MemberShiftAssignment_shiftId_fkey"
    FOREIGN KEY ("shiftId") REFERENCES "MemberShift"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "MemberShiftAssignment_memberId_fkey"
    FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "MemberShiftAssignment_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
