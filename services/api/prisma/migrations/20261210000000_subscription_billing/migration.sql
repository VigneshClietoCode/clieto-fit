CREATE TABLE "PlatformSubscriptionPlan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "billingCycle" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "trialDays" INTEGER NOT NULL DEFAULT 0,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 0,
    "clientLimit" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "promotionalAmountMinor" INTEGER,
    "promotionStartsAt" TIMESTAMP(3),
    "promotionEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformSubscriptionPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GymSubscription" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "billingCycle" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "graceEndsAt" TIMESTAMP(3),
    "cancelAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GymSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GymMembershipPlan" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "billingCycle" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "taxPercentMinor" INTEGER NOT NULL DEFAULT 0,
    "trialDays" INTEGER NOT NULL DEFAULT 0,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 0,
    "includedServices" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "renewalPolicy" TEXT NOT NULL DEFAULT 'MANUAL',
    "cancellationPolicy" TEXT NOT NULL DEFAULT 'AT_PERIOD_END',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "promotionalAmountMinor" INTEGER,
    "promotionStartsAt" TIMESTAMP(3),
    "promotionEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GymMembershipPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ClientSubscription" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "graceEndsAt" TIMESTAMP(3),
    "trialEndsAt" TIMESTAMP(3),
    "cancelAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ClientSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubscriptionFeature" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubscriptionFeature_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlatformPlanEntitlement" (
    "planId" TEXT NOT NULL,
    "featureCode" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "limitValue" INTEGER,
    CONSTRAINT "PlatformPlanEntitlement_pkey" PRIMARY KEY ("planId", "featureCode")
);

CREATE TABLE "DiscountOffer" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "gymId" TEXT,
    "platformPlanId" TEXT,
    "gymPlanId" TEXT,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "discountType" TEXT NOT NULL,
    "discountValueMinor" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "redemptions" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DiscountOffer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "billingLevel" TEXT NOT NULL,
    "gymId" TEXT,
    "memberId" TEXT,
    "gymSubscriptionId" TEXT,
    "clientSubscriptionId" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paymentMethod" TEXT,
    "gatewayProvider" TEXT,
    "gatewayAccountId" TEXT,
    "gatewayTransactionId" TEXT,
    "merchantReference" TEXT,
    "offlineReference" TEXT,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "refundedAmountMinor" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentGatewayEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "signatureValid" BOOLEAN NOT NULL,
    "payloadDigest" TEXT NOT NULL,
    "processingStatus" TEXT NOT NULL DEFAULT 'RECEIVED',
    "transactionId" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentGatewayEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "billingLevel" TEXT NOT NULL,
    "issueDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "amountMinor" INTEGER NOT NULL,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "receiptUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubscriptionHistory" (
    "id" TEXT NOT NULL,
    "billingLevel" TEXT NOT NULL,
    "gymSubscriptionId" TEXT,
    "clientSubscriptionId" TEXT,
    "actorId" TEXT,
    "eventType" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubscriptionHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationRecord" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "gymId" TEXT,
    "channel" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GymMembershipPlan_gymId_name_key" ON "GymMembershipPlan"("gymId", "name");
CREATE INDEX "GymMembershipPlan_gymId_active_idx" ON "GymMembershipPlan"("gymId", "active");
CREATE UNIQUE INDEX "SubscriptionFeature_code_key" ON "SubscriptionFeature"("code");
CREATE UNIQUE INDEX "DiscountOffer_gymId_code_key" ON "DiscountOffer"("gymId", "code");
CREATE INDEX "DiscountOffer_scope_active_startsAt_endsAt_idx" ON "DiscountOffer"("scope", "active", "startsAt", "endsAt");
CREATE UNIQUE INDEX "PaymentTransaction_gatewayProvider_gatewayTransactionId_key" ON "PaymentTransaction"("gatewayProvider", "gatewayTransactionId");
CREATE UNIQUE INDEX "PaymentTransaction_gatewayProvider_merchantReference_key" ON "PaymentTransaction"("gatewayProvider", "merchantReference");
CREATE INDEX "PaymentTransaction_billingLevel_gymId_status_idx" ON "PaymentTransaction"("billingLevel", "gymId", "status");
CREATE INDEX "PaymentTransaction_memberId_status_idx" ON "PaymentTransaction"("memberId", "status");
CREATE INDEX "PaymentTransaction_createdAt_idx" ON "PaymentTransaction"("createdAt");
CREATE UNIQUE INDEX "PaymentGatewayEvent_provider_providerEventId_key" ON "PaymentGatewayEvent"("provider", "providerEventId");
CREATE INDEX "PaymentGatewayEvent_provider_processingStatus_idx" ON "PaymentGatewayEvent"("provider", "processingStatus");
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");
CREATE INDEX "Invoice_transactionId_idx" ON "Invoice"("transactionId");
CREATE INDEX "GymSubscription_gymId_status_currentPeriodEnd_idx" ON "GymSubscription"("gymId", "status", "currentPeriodEnd");
CREATE INDEX "GymSubscription_status_currentPeriodEnd_idx" ON "GymSubscription"("status", "currentPeriodEnd");
CREATE INDEX "ClientSubscription_gymId_status_endAt_idx" ON "ClientSubscription"("gymId", "status", "endAt");
CREATE INDEX "ClientSubscription_memberId_status_idx" ON "ClientSubscription"("memberId", "status");
CREATE INDEX "SubscriptionHistory_billingLevel_createdAt_idx" ON "SubscriptionHistory"("billingLevel", "createdAt");
CREATE INDEX "SubscriptionHistory_gymSubscriptionId_createdAt_idx" ON "SubscriptionHistory"("gymSubscriptionId", "createdAt");
CREATE INDEX "SubscriptionHistory_clientSubscriptionId_createdAt_idx" ON "SubscriptionHistory"("clientSubscriptionId", "createdAt");
CREATE INDEX "NotificationRecord_recipientId_readAt_createdAt_idx" ON "NotificationRecord"("recipientId", "readAt", "createdAt");
CREATE INDEX "NotificationRecord_gymId_type_createdAt_idx" ON "NotificationRecord"("gymId", "type", "createdAt");

ALTER TABLE "GymSubscription" ADD CONSTRAINT "GymSubscription_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GymSubscription" ADD CONSTRAINT "GymSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PlatformSubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GymMembershipPlan" ADD CONSTRAINT "GymMembershipPlan_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientSubscription" ADD CONSTRAINT "ClientSubscription_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientSubscription" ADD CONSTRAINT "ClientSubscription_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientSubscription" ADD CONSTRAINT "ClientSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "GymMembershipPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformPlanEntitlement" ADD CONSTRAINT "PlatformPlanEntitlement_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PlatformSubscriptionPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlatformPlanEntitlement" ADD CONSTRAINT "PlatformPlanEntitlement_featureCode_fkey" FOREIGN KEY ("featureCode") REFERENCES "SubscriptionFeature"("code") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscountOffer" ADD CONSTRAINT "DiscountOffer_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscountOffer" ADD CONSTRAINT "DiscountOffer_platformPlanId_fkey" FOREIGN KEY ("platformPlanId") REFERENCES "PlatformSubscriptionPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscountOffer" ADD CONSTRAINT "DiscountOffer_gymPlanId_fkey" FOREIGN KEY ("gymPlanId") REFERENCES "GymMembershipPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_gymSubscriptionId_fkey" FOREIGN KEY ("gymSubscriptionId") REFERENCES "GymSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_clientSubscriptionId_fkey" FOREIGN KEY ("clientSubscriptionId") REFERENCES "ClientSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentGatewayEvent" ADD CONSTRAINT "PaymentGatewayEvent_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PaymentTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_gymSubscriptionId_fkey" FOREIGN KEY ("gymSubscriptionId") REFERENCES "GymSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_clientSubscriptionId_fkey" FOREIGN KEY ("clientSubscriptionId") REFERENCES "ClientSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "NotificationRecord" ADD CONSTRAINT "NotificationRecord_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
