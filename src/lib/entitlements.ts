import { Prisma, type UsageResource } from "@prisma/client";
import { db } from "./db";
import { plans, sharedCeiling } from "./pricing";

type Executor = Pick<Prisma.TransactionClient, "$queryRaw">;
export const TRIAL_DAYS = plans.trial.days;

export class QuotaExceededError extends Error {
  constructor(readonly resource: UsageResource) {
    super(resource === "CAPTURE" ? "Monthly document limit reached" : "Monthly shared AI limit reached. Add your own key in Settings or wait until next month.");
  }
}

function entitlement(userId: string) {
  return Prisma.sql`
    WITH account AS (
      SELECT u."captureLimitOverride", u."aiRequestLimitOverride", s."planId",
        s."planId" IS NULL AND u."deletionRequestedAt" IS NULL AND
          u."trialStartedAt" + ${TRIAL_DAYS} * INTERVAL '1 day' > timezone('UTC', CURRENT_TIMESTAMP) AS trial
      FROM "User" u LEFT JOIN "Subscription" s ON s."userId" = u.id
        AND s.status IN ('ACTIVE', 'PAST_DUE', 'ENDED') AND s."paidThrough" > timezone('UTC', CURRENT_TIMESTAMP)
      WHERE u.id = ${userId}
    )
    SELECT CASE WHEN p.id = 'pro_legacy' THEN 'pro' ELSE p.id END AS id,
      CASE WHEN o.trial THEN 'Pro trial' ELSE p.name END AS name, p."monthlyPricePaise",
      COALESCE(o."captureLimitOverride", CASE WHEN o.trial THEN ${plans.trial.captures}::int ELSE p."captureLimit" END) AS "captureLimit",
      LEAST(COALESCE(o."aiRequestLimitOverride", CASE WHEN o.trial THEN ${plans.trial.requests}::int ELSE p."aiRequestLimit" END),
        ${sharedCeiling()}::int) AS "aiRequestLimit",
      date_trunc('month', timezone('Asia/Kolkata', CURRENT_TIMESTAMP))::date AS "periodStart"
    FROM account o JOIN "Plan" p ON p.id = COALESCE(o."planId", CASE WHEN o.trial THEN 'pro' ELSE 'free' END)
  `;
}

export async function consumeUsage(userId: string, resource: UsageResource, executor: Executor = db) {
  const limitColumn = resource === "CAPTURE" ? Prisma.sql`"captureLimit"` : Prisma.sql`"aiRequestLimit"`;
  const rows = await executor.$queryRaw<{ used: number }[]>(Prisma.sql`
    WITH entitlement AS (${entitlement(userId)})
    INSERT INTO "UsageCounter" ("userId", "resource", "periodStart", "used")
    SELECT ${userId}, ${resource}::"UsageResource", "periodStart", 1
    FROM entitlement WHERE ${limitColumn} IS NULL OR ${limitColumn} > 0
    ON CONFLICT ("userId", "resource", "periodStart") DO UPDATE
      SET "used" = "UsageCounter"."used" + 1
      WHERE (SELECT ${limitColumn} IS NULL OR "UsageCounter"."used" < ${limitColumn} FROM entitlement)
    RETURNING "used"
  `);
  if (!rows.length) throw new QuotaExceededError(resource);
}

export async function getBillingSummary(userId: string) {
  const [summary] = await db.$queryRaw<{
    id: string;
    name: string;
    monthlyPricePaise: number;
    captureLimit: number | null;
    aiRequestLimit: number;
    periodStart: string;
    captureUsed: number;
    aiRequestsUsed: number;
  }[]>(Prisma.sql`
    WITH entitlement AS (${entitlement(userId)})
    SELECT p.id, p.name, p."monthlyPricePaise", p."captureLimit", p."aiRequestLimit",
      to_char(p."periodStart", 'YYYY-MM-DD') AS "periodStart",
      COALESCE(MAX(c.used) FILTER (WHERE c.resource = 'CAPTURE'), 0) AS "captureUsed",
      COALESCE(MAX(c.used) FILTER (WHERE c.resource = 'AI_REQUEST'), 0) AS "aiRequestsUsed"
    FROM entitlement p
    LEFT JOIN "UsageCounter" c ON c."userId" = ${userId} AND c."periodStart" = p."periodStart"
    GROUP BY p.id, p.name, p."monthlyPricePaise", p."captureLimit", p."aiRequestLimit", p."periodStart"
  `);
  if (!summary) throw new Error("Plan catalog is unavailable");
  return summary;
}

export async function assertCanCapture(userId: string) {
  const plan = await getBillingSummary(userId);
  if (plan.captureLimit !== null && plan.captureUsed >= plan.captureLimit) throw new QuotaExceededError("CAPTURE");
}

export async function startTrial(userId: string) {
  const [result] = await db.$queryRaw<{ trialStartedAt: Date }[]>(Prisma.sql`
    UPDATE "User" u SET "trialStartedAt" = timezone('UTC', CURRENT_TIMESTAMP), "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
    WHERE u.id = ${userId} AND u."trialStartedAt" IS NULL AND u."deletionRequestedAt" IS NULL
      AND NOT EXISTS (SELECT FROM "Subscription" s WHERE s."userId" = u.id)
    RETURNING "trialStartedAt"
  `);
  return result ? new Date(result.trialStartedAt.getTime() + TRIAL_DAYS * 86_400_000) : null;
}
