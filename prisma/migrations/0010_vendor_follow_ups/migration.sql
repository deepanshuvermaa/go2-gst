CREATE TYPE "VendorFollowUpStatus" AS ENUM ('DRAFT', 'SENT', 'RESOLVED');

CREATE TABLE "VendorFollowUp" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "buyerGstin" TEXT NOT NULL,
  "supplierGstin" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "documents" JSONB NOT NULL,
  "status" "VendorFollowUpStatus" NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "VendorFollowUp_userId_buyerGstin_supplierGstin_period_key" ON "VendorFollowUp"("userId", "buyerGstin", "supplierGstin", "period");
CREATE INDEX "VendorFollowUp_userId_buyerGstin_status_period_idx" ON "VendorFollowUp"("userId", "buyerGstin", "status", "period");
