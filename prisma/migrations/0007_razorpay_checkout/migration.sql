ALTER TABLE "Subscription"
  ADD COLUMN "providerPlanId" TEXT,
  ADD COLUMN "checkoutUrl" TEXT,
  ADD COLUMN "checkoutExpiresAt" TIMESTAMP(3),
  ADD COLUMN "checkoutAttemptId" TEXT,
  ADD COLUMN "providerEventAt" TIMESTAMP(3);

CREATE TABLE "BillingWebhookReceipt" (
  "id" TEXT PRIMARY KEY,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
