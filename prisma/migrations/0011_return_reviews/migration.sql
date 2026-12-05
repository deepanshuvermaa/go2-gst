CREATE TYPE "ReturnReviewDecision" AS ENUM ('APPROVED', 'CHANGES_REQUESTED');

CREATE TABLE "ReturnReview" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "reviewerOrganizationId" TEXT REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "reviewerName" TEXT NOT NULL,
  "gstin" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decision" "ReturnReviewDecision",
  "decidedAt" TIMESTAMP(3),
  "reason" TEXT,
  CONSTRAINT "ReturnReview_decision_check" CHECK ((
    ("decision" IS NULL AND "decidedAt" IS NULL AND "reason" IS NULL)
    OR ("decision" = 'APPROVED' AND "decidedAt" IS NOT NULL AND "reason" IS NULL)
    OR ("decision" = 'CHANGES_REQUESTED' AND "decidedAt" IS NOT NULL AND length("reason") BETWEEN 1 AND 500 AND "reason" IS NOT NULL)
  ) IS TRUE)
);

CREATE INDEX "ReturnReview_userId_period_submittedAt_idx" ON "ReturnReview"("userId", "period", "submittedAt");
CREATE INDEX "ReturnReview_reviewerOrganizationId_period_submittedAt_idx" ON "ReturnReview"("reviewerOrganizationId", "period", "submittedAt");
CREATE UNIQUE INDEX "ReturnReview_pending_key" ON "ReturnReview"("userId", "gstin", "period")
  WHERE "decision" IS NULL AND "reviewerOrganizationId" IS NOT NULL;
