ALTER TABLE "User" ADD COLUMN "firebaseUid" TEXT;
CREATE UNIQUE INDEX "User_firebaseUid_key" ON "User"("firebaseUid");

-- Require a fresh, authenticated link for chats associated before the webhook
-- was authenticated. The previously assigned chat owner cannot be verified.
UPDATE "User"
SET "telegramChatId" = NULL, "telegramLinkToken" = NULL, "telegramLinkExpiresAt" = NULL
WHERE "telegramChatId" IS NOT NULL OR "telegramLinkToken" IS NOT NULL;
