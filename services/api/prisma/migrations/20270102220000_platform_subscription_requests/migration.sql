CREATE TABLE "PlatformSubscriptionRequest" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "pendingGymId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "viewedAt" TIMESTAMP(3),
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSubscriptionRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlatformSubscriptionRequest_pendingGymId_key"
ON "PlatformSubscriptionRequest"("pendingGymId");
CREATE INDEX "PlatformSubscriptionRequest_gymId_status_createdAt_idx"
ON "PlatformSubscriptionRequest"("gymId", "status", "createdAt");
CREATE INDEX "PlatformSubscriptionRequest_status_viewedAt_createdAt_idx"
ON "PlatformSubscriptionRequest"("status", "viewedAt", "createdAt");
CREATE INDEX "PlatformSubscriptionRequest_requestedById_createdAt_idx"
ON "PlatformSubscriptionRequest"("requestedById", "createdAt");

ALTER TABLE "PlatformSubscriptionRequest"
ADD CONSTRAINT "PlatformSubscriptionRequest_gymId_fkey"
FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlatformSubscriptionRequest"
ADD CONSTRAINT "PlatformSubscriptionRequest_requestedById_fkey"
FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
