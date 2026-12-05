ALTER TABLE "User"
  ADD COLUMN "trialStartedAt" TIMESTAMP(3),
  ADD COLUMN "deletionRequestedAt" TIMESTAMP(3),
  ADD COLUMN "deletionLeaseUntil" TIMESTAMP(3);

ALTER TABLE "Subscription" ADD COLUMN "invoiceContext" JSONB;

CREATE TABLE "BillingInvoice" (
  "paymentId" TEXT PRIMARY KEY,
  "userId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "number" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL,
  "totalPaise" INTEGER NOT NULL CHECK ("totalPaise" > 0),
  "snapshot" JSONB NOT NULL
);
CREATE UNIQUE INDEX "BillingInvoice_number_key" ON "BillingInvoice"("number");
CREATE INDEX "BillingInvoice_userId_issuedAt_idx" ON "BillingInvoice"("userId", "issuedAt");

CREATE TABLE "BillingInvoiceSequence" (
  "financialYear" TEXT PRIMARY KEY,
  "lastNumber" INTEGER NOT NULL CHECK ("lastNumber" > 0)
);
