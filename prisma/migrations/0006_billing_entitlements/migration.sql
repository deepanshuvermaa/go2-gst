CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'PAST_DUE', 'ENDED');
CREATE TYPE "UsageResource" AS ENUM ('CAPTURE', 'AI_REQUEST');

CREATE TABLE "Plan" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "monthlyPricePaise" INTEGER NOT NULL CHECK ("monthlyPricePaise" >= 0),
  "captureLimit" INTEGER CHECK ("captureLimit" >= 0),
  "aiRequestLimit" INTEGER CHECK ("aiRequestLimit" >= 0)
);
INSERT INTO "Plan" ("id", "name", "monthlyPricePaise", "captureLimit", "aiRequestLimit") VALUES
  ('free', 'Free', 0, 25, 50),
  ('pro', 'Pro', 29900, NULL, 500);

CREATE TABLE "Subscription" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "planId" TEXT NOT NULL REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING',
  "paidThrough" TIMESTAMP(3),
  "providerSubscriptionId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "Subscription_providerSubscriptionId_key" ON "Subscription"("providerSubscriptionId");

CREATE TABLE "UsageCounter" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "resource" "UsageResource" NOT NULL,
  "periodStart" DATE NOT NULL,
  "used" INTEGER NOT NULL CHECK ("used" >= 0),
  PRIMARY KEY ("userId", "resource", "periodStart")
);
