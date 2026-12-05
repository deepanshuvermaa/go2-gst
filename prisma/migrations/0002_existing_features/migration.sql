-- Bring migration-only installations up to the pre-existing ITR and Telegram schema.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramChatId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramLinkToken" TEXT;

CREATE TABLE IF NOT EXISTS "ITRComputation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assessmentYear" TEXT NOT NULL,
    "financialYear" TEXT NOT NULL,
    "residentialStatus" TEXT NOT NULL DEFAULT 'RESIDENT',
    "ageBracket" TEXT NOT NULL DEFAULT 'BELOW_60',
    "reconciledInput" JSONB NOT NULL,
    "sourceDocs" JSONB,
    "recommendedRegime" TEXT NOT NULL,
    "oldRegimeResult" JSONB NOT NULL,
    "newRegimeResult" JSONB NOT NULL,
    "selectedForm" TEXT,
    "presumptiveScheme" TEXT,
    "itrJson" JSONB,
    "worksheetHtml" TEXT,
    "advanceTaxSchedule" JSONB,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastReminderAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ITRComputation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ITRComputation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeductionProof" (
    "id" TEXT NOT NULL,
    "itrId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "description" TEXT,
    "documentUrl" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeductionProof_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeductionProof_itrId_fkey" FOREIGN KEY ("itrId") REFERENCES "ITRComputation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "User_telegramChatId_key" ON "User"("telegramChatId");
CREATE UNIQUE INDEX IF NOT EXISTS "User_telegramLinkToken_key" ON "User"("telegramLinkToken");
CREATE INDEX IF NOT EXISTS "User_telegramChatId_idx" ON "User"("telegramChatId");
CREATE INDEX IF NOT EXISTS "ITRComputation_userId_idx" ON "ITRComputation"("userId");
CREATE INDEX IF NOT EXISTS "ITRComputation_remindersEnabled_idx" ON "ITRComputation"("remindersEnabled");
CREATE UNIQUE INDEX IF NOT EXISTS "ITRComputation_userId_assessmentYear_key" ON "ITRComputation"("userId", "assessmentYear");
CREATE INDEX IF NOT EXISTS "DeductionProof_itrId_idx" ON "DeductionProof"("itrId");
