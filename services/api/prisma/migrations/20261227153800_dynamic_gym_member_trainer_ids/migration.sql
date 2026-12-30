ALTER TABLE "Gym"
ADD COLUMN "code" TEXT;

WITH ranked_gyms AS (
  SELECT
    "id",
    'GYM-' || LEFT(regexp_replace(upper("name"), '[^A-Z]', '', 'g') || 'XX', 2) AS base_code,
    row_number() OVER (
      PARTITION BY LEFT(regexp_replace(upper("name"), '[^A-Z]', '', 'g') || 'XX', 2)
      ORDER BY "createdAt", "id"
    ) AS code_number
  FROM "Gym"
)
UPDATE "Gym" AS gym
SET "code" = CASE
  WHEN ranked_gyms.code_number = 1 THEN ranked_gyms.base_code
  ELSE ranked_gyms.base_code || '-' || ranked_gyms.code_number::TEXT
END
FROM ranked_gyms
WHERE gym."id" = ranked_gyms."id";

ALTER TABLE "Gym"
ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX "Gym_code_key" ON "Gym"("code");

CREATE TABLE "GymCodeSequence" (
  "prefix" TEXT NOT NULL,
  "lastNumber" BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT "GymCodeSequence_pkey" PRIMARY KEY ("prefix")
);

INSERT INTO "GymCodeSequence" ("prefix", "lastNumber")
SELECT
  'GYM-' || LEFT(regexp_replace(upper("name"), '[^A-Z]', '', 'g') || 'XX', 2),
  COUNT(*)
FROM "Gym"
GROUP BY LEFT(regexp_replace(upper("name"), '[^A-Z]', '', 'g') || 'XX', 2);

ALTER TABLE "User"
ADD COLUMN "memberCode" TEXT,
ADD COLUMN "trainerCode" TEXT;

WITH ranked_members AS (
  SELECT
    account."id",
    gym."code",
    row_number() OVER (PARTITION BY account."gymId" ORDER BY account."createdAt", account."id") AS account_number
  FROM "User" AS account
  JOIN "Gym" AS gym ON gym."id" = account."gymId"
  WHERE account."role" = 'USER'
)
UPDATE "User" AS account
SET "memberCode" = ranked_members."code" || '-MEM-' ||
  lpad(ranked_members.account_number::TEXT, GREATEST(4, length(ranked_members.account_number::TEXT)), '0')
FROM ranked_members
WHERE account."id" = ranked_members."id";

WITH ranked_trainers AS (
  SELECT
    account."id",
    gym."code",
    row_number() OVER (PARTITION BY account."gymId" ORDER BY account."createdAt", account."id") AS account_number
  FROM "User" AS account
  JOIN "Gym" AS gym ON gym."id" = account."gymId"
  WHERE account."role" = 'TRAINER'
)
UPDATE "User" AS account
SET "trainerCode" = ranked_trainers."code" || '-TRN-' ||
  lpad(ranked_trainers.account_number::TEXT, GREATEST(4, length(ranked_trainers.account_number::TEXT)), '0')
FROM ranked_trainers
WHERE account."id" = ranked_trainers."id";

UPDATE "MemberProfile" AS profile
SET "memberId" = account."memberCode"
FROM "User" AS account
WHERE profile."userId" = account."id"
  AND account."role" = 'USER'
  AND account."memberCode" IS NOT NULL;

CREATE UNIQUE INDEX "User_memberCode_key" ON "User"("memberCode");
CREATE UNIQUE INDEX "User_trainerCode_key" ON "User"("trainerCode");

CREATE TABLE "GymAccountSequence" (
  "gymId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "lastNumber" BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT "GymAccountSequence_pkey" PRIMARY KEY ("gymId", "category"),
  CONSTRAINT "GymAccountSequence_gymId_fkey"
    FOREIGN KEY ("gymId") REFERENCES "Gym"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "GymAccountSequence" ("gymId", "category", "lastNumber")
SELECT "gymId", 'MEMBER', COUNT(*)
FROM "User"
WHERE "role" = 'USER' AND "gymId" IS NOT NULL
GROUP BY "gymId";

INSERT INTO "GymAccountSequence" ("gymId", "category", "lastNumber")
SELECT "gymId", 'TRAINER', COUNT(*)
FROM "User"
WHERE "role" = 'TRAINER' AND "gymId" IS NOT NULL
GROUP BY "gymId";
