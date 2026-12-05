CREATE TABLE "RateLimit" (
  "key" TEXT PRIMARY KEY,
  "count" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "RateLimit_expiresAt_idx" ON "RateLimit"("expiresAt");

ALTER TABLE "User" ADD COLUMN "telegramLinkExpiresAt" TIMESTAMP(3);
UPDATE "User" SET "telegramLinkToken" = NULL WHERE "telegramLinkToken" IS NOT NULL;
DELETE FROM "Session" WHERE split_part("token", '_', 1) = 'tg';
