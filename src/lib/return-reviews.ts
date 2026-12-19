import { Prisma } from "@prisma/client";
import { acceptedClient } from "./ca-portal";
import { db } from "./db";
import { normalizeGSTIN } from "./gstr2b";
import type { parseReportingMonth } from "./reporting-period";
import { inspectGstr1, readGstr3b, ReturnDraftLimitError } from "./return-drafts";

type ReportingMonth = NonNullable<ReturnType<typeof parseReportingMonth>>;
type DatabaseTransaction = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type ReviewScope = { userId: string } | { accountantOrganizationId: string };

const metadata = {
  id: true, userId: true, gstin: true, period: true, reviewerOrganizationId: true,
  reviewerName: true, submittedAt: true, decidedAt: true, decision: true, reason: true,
} as const satisfies Prisma.ReturnReviewSelect;

export class ReturnReviewError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function scopeFilter(scope: ReviewScope): Prisma.ReturnReviewWhereInput {
  if ("userId" in scope) return { userId: scope.userId };
  const organizationId = scope.accountantOrganizationId;
  return { reviewerOrganizationId: organizationId, user: acceptedClient(organizationId) };
}

export function listReturnReviews(scope: ReviewScope, period: string) {
  return db.returnReview.findMany({
    where: { ...scopeFilter(scope), period }, select: metadata,
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: 100,
  });
}

export function readReturnReview(scope: ReviewScope, id: string) {
  return db.returnReview.findFirst({
    where: { ...scopeFilter(scope), id }, select: { ...metadata, snapshot: true },
  });
}

// Mutations take the consent row lock before changing any review, including revocation.
async function lockConsent(tx: DatabaseTransaction, userId: string, organizationId: string) {
  const [reviewer] = await tx.$queryRaw<{ name: string }[]>`
    SELECT org.name FROM "CAClientLink" AS link
    JOIN "Organization" AS org ON org.id = link."organizationId"
    JOIN "User" AS accountant ON accountant.id = org."ownerId"
    JOIN "User" AS client ON client.id = link."clientId"
    WHERE link."clientId" = ${userId} AND org.id = ${organizationId} AND link."acceptedAt" IS NOT NULL
      AND client.role = 'CLIENT' AND client."deletionRequestedAt" IS NULL
      AND accountant.role = 'CA' AND accountant."deletionRequestedAt" IS NULL
    FOR UPDATE OF link
  `;
  if (!reviewer) throw new ReturnReviewError("Accountant access is unavailable", 404);
  return reviewer;
}

export async function submitReturnReview(userId: string, organizationId: string, month: ReportingMonth) {
  try {
    return await db.$transaction(async (tx) => {
      const reviewer = await lockConsent(tx, userId, organizationId);
      const profile = await tx.organization.findUnique({ where: { ownerId: userId }, select: { gstin: true } });
      const gstin = normalizeGSTIN(profile?.gstin);
      if (!gstin) throw new ReturnReviewError("Set a valid business GSTIN in Settings first", 409);
      const period = month.period;
      const pending = await tx.returnReview.findFirst({
        where: { userId, gstin, period, decision: null, reviewerOrganizationId: { not: null } }, select: { id: true },
      });
      if (pending) throw new ReturnReviewError("A draft is already awaiting review for this GSTIN and month", 409);
      const filingPeriod = `${String(month.month).padStart(2, "0")}${month.year}`;
      const draft = await inspectGstr1(tx, userId, month.invoiceDate, gstin, filingPeriod, 10_001);
      if (!draft.json) throw new ReturnReviewError(`${draft.issues[0].message} Check GSTR-1 on Monthly GST return before submitting.`, 422);
      const gstr1 = draft.json;
      const gstr3b = await readGstr3b(tx, userId, month.invoiceDate, 10_001);
      const serialized = JSON.stringify({ version: 1, gstr1, gstr3b });
      if (Buffer.byteLength(serialized) > 4 * 1024 * 1024) {
        throw new ReturnReviewError("The draft exceeds the review size limit", 422);
      }
      const snapshot = JSON.parse(serialized) as Prisma.InputJsonObject;
      return tx.returnReview.create({
        data: { userId, gstin, period, reviewerOrganizationId: organizationId, reviewerName: reviewer.name, snapshot },
        select: metadata,
      });
    }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
  } catch (error) {
    if (error instanceof ReturnDraftLimitError) throw new ReturnReviewError(error.message, 422);
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      throw new ReturnReviewError("The review changed. Reload the month before submitting again", 409);
    }
    throw error;
  }
}

export function decideReturnReview(organizationId: string, id: string, decision: "APPROVED" | "CHANGES_REQUESTED", reason: string | null) {
  return db.$transaction(async (tx) => {
    const review = await tx.returnReview.findFirst({
      where: { id, ...scopeFilter({ accountantOrganizationId: organizationId }) }, select: { userId: true },
    });
    if (!review) throw new ReturnReviewError("Review unavailable", 404);
    await lockConsent(tx, review.userId, organizationId);
    const changed = await tx.returnReview.updateMany({
      where: { id, reviewerOrganizationId: organizationId, decision: null },
      data: { decision, reason, decidedAt: new Date() },
    });
    if (!changed.count) throw new ReturnReviewError("This review already has a decision", 409);
  });
}
