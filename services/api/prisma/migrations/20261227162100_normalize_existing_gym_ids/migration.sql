WITH gym_codes AS (
  SELECT
    "id",
    regexp_match("code", '^(GYM-[A-Z]{2})-([0-9]+)$') AS parts
  FROM "Gym"
)
UPDATE "Gym" AS gym
SET "code" = gym_codes.parts[1] || '-' ||
  lpad(
    CASE
      WHEN gym_codes.parts[2]::BIGINT > 1
        THEN (gym_codes.parts[2]::BIGINT - 1)::TEXT
      ELSE gym_codes.parts[2]
    END,
    GREATEST(
      2,
      length(
        CASE
          WHEN gym_codes.parts[2]::BIGINT > 1
            THEN (gym_codes.parts[2]::BIGINT - 1)::TEXT
          ELSE gym_codes.parts[2]
        END
      )
    ),
    '0'
  )
FROM gym_codes
WHERE gym."id" = gym_codes."id"
  AND gym_codes.parts IS NOT NULL
  AND gym_codes.parts[2] !~ '^0[0-9]+$';

WITH member_codes AS (
  SELECT
    "id",
    regexp_match("memberCode", '^(GYM-[A-Z]{2})(-([0-9]+))?-MEM-([0-9]+)$') AS parts
  FROM "User"
  WHERE "memberCode" IS NOT NULL
),
normalized_member_codes AS (
  SELECT
    "id",
    parts[1] ||
      CASE
        WHEN parts[3] IS NULL THEN ''
        WHEN parts[3] !~ '^0[0-9]+$' AND parts[3]::BIGINT > 1
          THEN '-' || lpad((parts[3]::BIGINT - 1)::TEXT, GREATEST(2, length((parts[3]::BIGINT - 1)::TEXT)), '0')
        ELSE '-' || lpad(parts[3], GREATEST(2, length(parts[3])), '0')
      END ||
      '-MEM-' || parts[4] AS "memberCode"
  FROM member_codes
  WHERE parts IS NOT NULL
)
UPDATE "User" AS account
SET "memberCode" = normalized_member_codes."memberCode"
FROM normalized_member_codes
WHERE account."id" = normalized_member_codes."id"
  AND account."memberCode" IS DISTINCT FROM normalized_member_codes."memberCode";

WITH trainer_codes AS (
  SELECT
    "id",
    regexp_match("trainerCode", '^(GYM-[A-Z]{2})(-([0-9]+))?-TRN-([0-9]+)$') AS parts
  FROM "User"
  WHERE "trainerCode" IS NOT NULL
),
normalized_trainer_codes AS (
  SELECT
    "id",
    parts[1] ||
      CASE
        WHEN parts[3] IS NULL THEN ''
        WHEN parts[3] !~ '^0[0-9]+$' AND parts[3]::BIGINT > 1
          THEN '-' || lpad((parts[3]::BIGINT - 1)::TEXT, GREATEST(2, length((parts[3]::BIGINT - 1)::TEXT)), '0')
        ELSE '-' || lpad(parts[3], GREATEST(2, length(parts[3])), '0')
      END ||
      '-TRN-' || parts[4] AS "trainerCode"
  FROM trainer_codes
  WHERE parts IS NOT NULL
)
UPDATE "User" AS account
SET "trainerCode" = normalized_trainer_codes."trainerCode"
FROM normalized_trainer_codes
WHERE account."id" = normalized_trainer_codes."id"
  AND account."trainerCode" IS DISTINCT FROM normalized_trainer_codes."trainerCode";

UPDATE "MemberProfile" AS profile
SET "memberId" = account."memberCode"
FROM "User" AS account
WHERE profile."userId" = account."id"
  AND account."role" = 'USER'
  AND account."memberCode" IS NOT NULL
  AND profile."memberId" IS DISTINCT FROM account."memberCode";
