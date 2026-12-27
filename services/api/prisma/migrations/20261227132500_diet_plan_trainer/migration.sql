ALTER TABLE "DietPlan"
ADD COLUMN "trainerId" TEXT;

CREATE INDEX "DietPlan_gymId_trainerId_idx"
ON "DietPlan"("gymId", "trainerId");

ALTER TABLE "DietPlan"
ADD CONSTRAINT "DietPlan_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
