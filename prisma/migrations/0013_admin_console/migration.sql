-- Account controls used by the admin console.
ALTER TABLE "User" ADD COLUMN "suspendedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "suspendReason" TEXT;
ALTER TABLE "User" ADD COLUMN "disabledFeatures" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "captureLimitOverride" INTEGER CHECK ("captureLimitOverride" >= 0);
ALTER TABLE "User" ADD COLUMN "aiRequestLimitOverride" INTEGER CHECK ("aiRequestLimitOverride" >= 0);

CREATE TABLE "AdminAuditLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT,
  "targetUserId" TEXT,
  "action" TEXT NOT NULL,
  "details" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");

CREATE TABLE "ErrorEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "event" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'server',
  "route" TEXT,
  "method" TEXT,
  "userId" TEXT,
  "message" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ErrorEvent_createdAt_idx" ON "ErrorEvent"("createdAt");

CREATE TABLE "Feedback" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  "page" TEXT,
  "rating" INTEGER CHECK ("rating" BETWEEN 1 AND 5),
  "message" TEXT NOT NULL,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Feedback_createdAt_idx" ON "Feedback"("createdAt");
