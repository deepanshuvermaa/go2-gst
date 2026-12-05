ALTER TABLE "Organization" ADD COLUMN "ownerId" TEXT;

-- Only unambiguous legacy organizations inherit ownership. Shared organizations
-- need manual attribution, and existing associations do not confer CA access.
UPDATE "Organization" AS organization
SET "ownerId" = owner.id
FROM (
  SELECT "organizationId", MIN(id) AS id
  FROM "User"
  WHERE "organizationId" IS NOT NULL
  GROUP BY "organizationId"
  HAVING COUNT(*) = 1
) AS owner
WHERE organization.id = owner."organizationId";

CREATE UNIQUE INDEX "Organization_ownerId_key" ON "Organization"("ownerId");
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "CAClientLink" (
  "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "phone" TEXT NOT NULL,
  "clientId" TEXT REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  CONSTRAINT "CAClientLink_pkey" PRIMARY KEY ("organizationId", "phone"),
  CONSTRAINT "CAClientLink_acceptance_check" CHECK (("clientId" IS NULL) = ("acceptedAt" IS NULL))
);
CREATE INDEX "CAClientLink_phone_expiresAt_idx" ON "CAClientLink"("phone", "expiresAt");
CREATE INDEX "CAClientLink_clientId_idx" ON "CAClientLink"("clientId");

CREATE TABLE "ProcessedDocument" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "vendor" TEXT NOT NULL,
  "gstin" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "documentType" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "date" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ProcessedDocument_userId_date_idx" ON "ProcessedDocument"("userId", "date");
