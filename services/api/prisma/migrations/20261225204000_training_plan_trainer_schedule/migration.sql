ALTER TABLE "TrainingPlan"
ADD COLUMN "trainerId" TEXT,
ADD COLUMN "schedule" TEXT NOT NULL DEFAULT '';

CREATE INDEX "TrainingPlan_gymId_trainerId_idx"
ON "TrainingPlan"("gymId", "trainerId");

ALTER TABLE "TrainingPlan"
ADD CONSTRAINT "TrainingPlan_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
