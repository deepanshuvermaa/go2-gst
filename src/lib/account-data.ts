import { db } from "./db";
import { getAdminAuth } from "./firebase-admin";
import { deleteDocument, isDocumentPath } from "./storage";

const DELETION_GRACE_MS = 24 * 60 * 60_000;
const DELETION_LEASE_MS = 15 * 60_000;

export class AccountDeletionBlocked extends Error {}

export function exportAccountData(userId: string) {
  return db.$transaction(async (tx) => {
    const [
      profile, org, transactions, documents, vendors, bankStatements,
      salesInvoices, returns, billingInvoices, usage, subscription, jobs, clientLinks, gstr2bStatements, vendorFollowUps, returnReviews,
    ] = await Promise.all([
      tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, phone: true, name: true, email: true, role: true, createdAt: true, trialStartedAt: true },
      }),
      tx.organization.findUnique({ where: { ownerId: userId }, omit: { inviteCode: true } }),
      tx.transaction.findMany({ where: { userId }, include: { lineItems: true } }),
      tx.processedDocument.findMany({ where: { userId } }),
      tx.vendor.findMany({ where: { userId } }),
      tx.bankStatement.findMany({ where: { userId }, include: { bankTransactions: true } }),
      tx.invoice.findMany({ where: { userId }, include: { items: true } }),
      tx.iTRComputation.findMany({ where: { userId }, include: { deductionProofs: true } }),
      tx.billingInvoice.findMany({ where: { userId } }),
      tx.usageCounter.findMany({ where: { userId } }),
      tx.subscription.findUnique({ where: { userId }, select: { planId: true, status: true, paidThrough: true } }),
      tx.queueJob.findMany({ where: { userId }, select: { id: true, type: true, result: true, createdAt: true, status: true } }),
      tx.cAClientLink.findMany({
        where: { clientId: userId },
        select: { acceptedAt: true, organization: { select: { name: true } } },
      }),
      tx.gstr2bStatement.findMany({ where: { userId } }),
      tx.vendorFollowUp.findMany({ where: { userId } }),
      tx.returnReview.findMany({ where: { userId } }),
    ]);
    const [correctionRules, groundTruth, evaluations, storedDocuments] = await Promise.all([
      org ? tx.correctionRule.findMany({ where: { orgId: org.id } }) : [],
      org ? tx.groundTruth.findMany({ where: { orgId: org.id } }) : [],
      org ? tx.evalRun.findMany({ where: { orgId: org.id } }) : [],
      tx.storedDocument.findMany({ where: { userId }, select: { path: true, contentType: true, createdAt: true } }),
    ]);
    return {
      exportedAt: new Date(), version: 1, profile, organization: org, transactions, documents,
      vendors, bankStatements, salesInvoices, returns, billingInvoices, usage, subscription,
      jobs, clientLinks, correctionRules, groundTruth, evaluations, gstr2bStatements, vendorFollowUps, returnReviews, storedDocuments,
    };
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function requestAccountDeletion(userId: string) {
  return db.$transaction(async (tx) => {
    const [account] = await tx.$queryRaw<{ deletionRequestedAt: Date | null }[]>`
      SELECT "deletionRequestedAt" FROM "User" WHERE id = ${userId} FOR UPDATE
    `;
    if (!account) throw new AccountDeletionBlocked("Account unavailable");
    if (account.deletionRequestedAt) return new Date(account.deletionRequestedAt.getTime() + DELETION_GRACE_MS);
    const subscription = await tx.subscription.findUnique({ where: { userId } });
    if (subscription && (subscription.status !== "ENDED" || (subscription.paidThrough && subscription.paidThrough > new Date()))) {
      throw new AccountDeletionBlocked("End your subscription and wait for the paid period to finish before deleting your account");
    }
    const [files, statements] = await Promise.all([
      tx.transaction.findMany({
        where: { userId, imageUrl: { not: null } }, select: { imageUrl: true, organizationId: true },
      }),
      tx.bankStatement.count({ where: { userId, fileUrl: { not: null } } }),
    ]);
    if (statements || files.some((file) => !file.imageUrl || !isDocumentPath(file.imageUrl, userId, file.organizationId))) {
      throw new AccountDeletionBlocked("Legacy documents must be migrated before this account can be deleted");
    }
    if (files.length && !process.env.FIREBASE_STORAGE_BUCKET) {
      const paths = files.map((file) => file.imageUrl!);
      const stored = await tx.storedDocument.count({ where: { userId, path: { in: paths } } });
      if (stored !== paths.length) throw new AccountDeletionBlocked("Document storage is unavailable for account deletion");
    }
    const requestedAt = new Date();
    await tx.user.update({
      where: { id: userId },
      data: { deletionRequestedAt: requestedAt, telegramChatId: null, telegramLinkToken: null, telegramLinkExpiresAt: null },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.aiCredential.deleteMany({ where: { userId } });
    return new Date(requestedAt.getTime() + DELETION_GRACE_MS);
  });
}

async function removeAccount(userId: string, firebaseUid: string | null, phone: string) {
  const [files, statements] = await Promise.all([
    db.transaction.findMany({ where: { userId, imageUrl: { not: null } }, select: { imageUrl: true, organizationId: true } }),
    db.bankStatement.count({ where: { userId, fileUrl: { not: null } } }),
  ]);
  if (statements || files.some((file) => !file.imageUrl || !isDocumentPath(file.imageUrl, userId, file.organizationId))) {
    throw new Error("Legacy documents require the storage migration");
  }
  for (const file of files) await deleteDocument(file.imageUrl!);
  if (firebaseUid) {
    await getAdminAuth().deleteUser(firebaseUid).catch((error: { code?: string }) => {
      if (error.code !== "auth/user-not-found") throw error;
    });
  }

  await db.$transaction(async (tx) => {
    const org = await tx.organization.findUnique({ where: { ownerId: userId }, select: { id: true } });
    if (org) {
      await tx.correctionRule.deleteMany({ where: { orgId: org.id } });
      await tx.groundTruth.deleteMany({ where: { orgId: org.id } });
      await tx.evalRun.deleteMany({ where: { orgId: org.id } });
      await tx.organization.delete({ where: { id: org.id } });
    }
    await tx.cAClientLink.deleteMany({ where: { phone, clientId: null } });
    await tx.storedDocument.deleteMany({ where: { userId } });
    await tx.transaction.deleteMany({ where: { userId } });
    await tx.vendor.deleteMany({ where: { userId } });
    await tx.bankStatement.deleteMany({ where: { userId } });
    await tx.invoice.deleteMany({ where: { userId } });
    await tx.queueJob.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });
}

export async function processAccountDeletions() {
  const now = new Date();
  const eligible = {
    deletionRequestedAt: { lte: new Date(now.getTime() - DELETION_GRACE_MS) },
    OR: [{ deletionLeaseUntil: null }, { deletionLeaseUntil: { lte: now } }],
  };
  const accounts = await db.user.findMany({
    where: eligible, orderBy: { deletionRequestedAt: "asc" }, take: 10,
    select: { id: true, firebaseUid: true, phone: true },
  });
  let deleted = 0;
  let failed = 0;
  for (const account of accounts) {
    const claimed = await db.user.updateMany({
      where: { id: account.id, ...eligible },
      data: { deletionLeaseUntil: new Date(Date.now() + DELETION_LEASE_MS) },
    });
    if (!claimed.count) continue;
    try {
      await removeAccount(account.id, account.firebaseUid, account.phone);
      deleted++;
    } catch {
      // Leave the lease to expire before retrying persistent storage failures.
      failed++;
    }
  }
  return { deleted, failed };
}
