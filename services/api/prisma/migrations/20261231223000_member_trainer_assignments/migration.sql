ALTER TABLE "User" ADD COLUMN "assignedTrainerId" TEXT;

WITH ranked_assignments AS (
  SELECT
    shift_member."memberId",
    trainer_shift."trainerId",
    ROW_NUMBER() OVER (
      PARTITION BY shift_member."memberId"
      ORDER BY trainer_shift."updatedAt" DESC, trainer_shift."createdAt" DESC, trainer_shift."id"
    ) AS assignment_rank
  FROM "ShiftMember" AS shift_member
  JOIN "TrainerShift" AS trainer_shift
    ON trainer_shift."id" = shift_member."shiftId"
   AND trainer_shift."active" = true
  JOIN "User" AS member
    ON member."id" = shift_member."memberId"
   AND member."gymId" = trainer_shift."gymId"
   AND member."role" = 'USER'
  JOIN "User" AS trainer
    ON trainer."id" = trainer_shift."trainerId"
   AND trainer."gymId" = trainer_shift."gymId"
   AND trainer."role" = 'TRAINER'
)
UPDATE "User" AS member
SET "assignedTrainerId" = ranked_assignments."trainerId"
FROM ranked_assignments
WHERE ranked_assignments.assignment_rank = 1
  AND member."id" = ranked_assignments."memberId";

CREATE INDEX "User_gymId_assignedTrainerId_idx"
  ON "User"("gymId", "assignedTrainerId");

ALTER TABLE "User"
  ADD CONSTRAINT "User_assignedTrainerId_fkey"
    FOREIGN KEY ("assignedTrainerId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
