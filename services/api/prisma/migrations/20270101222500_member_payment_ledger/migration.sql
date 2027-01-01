ALTER TABLE "ClientSubscription"
ADD COLUMN "expectedAmountMinor" INTEGER NOT NULL DEFAULT 0;

UPDATE "ClientSubscription" AS subscription
SET "expectedAmountMinor" =
  COALESCE(plan."promotionalAmountMinor", plan."amountMinor")
  + plan."joiningFeeMinor"
  + CAST(ROUND(
      (COALESCE(plan."promotionalAmountMinor", plan."amountMinor") + plan."joiningFeeMinor")
      * plan."taxPercentMinor" / 100000.0
    ) AS INTEGER)
FROM "GymMembershipPlan" AS plan
WHERE subscription."planId" = plan."id";

ALTER TABLE "PaymentTransaction"
ADD COLUMN "billingMonth" TEXT,
ADD COLUMN "expectedAmountMinor" INTEGER,
ADD COLUMN "paymentType" TEXT;

UPDATE "PaymentTransaction" AS payment
SET "expectedAmountMinor" = subscription."expectedAmountMinor",
    "paymentType" = CASE
      WHEN payment."amountMinor" + payment."taxMinor" >= subscription."expectedAmountMinor"
        THEN 'FULL'
      ELSE 'PARTIAL'
    END
FROM "ClientSubscription" AS subscription
WHERE payment."clientSubscriptionId" = subscription."id";

UPDATE "PaymentTransaction"
SET "billingMonth" = to_char(COALESCE("confirmedAt", "createdAt"), 'YYYY-MM')
WHERE "billingLevel" = 'GYM_CLIENT'
  AND "clientSubscriptionId" IS NOT NULL
  AND "billingMonth" IS NULL;
