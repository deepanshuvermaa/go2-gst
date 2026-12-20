BEGIN;

-- Keep existing mandates and pending payments on the terms they were issued
-- against. Never reprice a renewal or reinterpret an issued invoice.
LOCK TABLE "Subscription" IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO "Plan" (id, name, "monthlyPricePaise", "captureLimit", "aiRequestLimit")
SELECT 'pro_legacy', 'Pro (legacy)', "monthlyPricePaise", "captureLimit", "aiRequestLimit"
FROM "Plan" WHERE id = 'pro' AND EXISTS (
  SELECT 1 FROM "Subscription" WHERE "planId" = 'pro' AND "providerSubscriptionId" IS NOT NULL
);
UPDATE "Subscription" SET "planId" = 'pro_legacy'
WHERE "planId" = 'pro' AND "providerSubscriptionId" IS NOT NULL;

UPDATE "Plan" SET "captureLimit" = 5, "aiRequestLimit" = 12 WHERE id = 'free';
UPDATE "Plan" SET "monthlyPricePaise" = 49900, "captureLimit" = 100, "aiRequestLimit" = 220
WHERE id = 'pro';

COMMIT;
