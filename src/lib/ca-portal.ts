import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { findReport } from "./purchase-reconciliation";
import { normalizeGSTIN, ReconciliationInputError } from "./gstr2b";

const BULK_CLIENT_LIMIT = 10;

export function parseBulkClientIds(input: unknown) {
  if (!Array.isArray(input) || input.length === 0 || input.length > BULK_CLIENT_LIMIT) return null;
  if (!input.every((id): id is string => typeof id === "string" && /^[a-z0-9_-]{1,80}$/i.test(id))) return null;
  return new Set(input).size === input.length ? input : null;
}

export function normalizeClientPhone(value: unknown) {
  if (typeof value !== "string") return null;
  const phone = value.trim().replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(phone)) return `+91${phone}`;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

export async function inviteClient(organizationId: string, phone: string) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  await db.$executeRaw`
    INSERT INTO "CAClientLink" ("organizationId", "phone", "invitedAt", "expiresAt")
    VALUES (${organizationId}, ${phone}, ${now}, ${expiresAt})
    ON CONFLICT ("organizationId", "phone") DO UPDATE
    SET "invitedAt" = EXCLUDED."invitedAt", "expiresAt" = EXCLUDED."expiresAt"
    WHERE "CAClientLink"."acceptedAt" IS NULL
  `;
}

export function getClientInvitations(phone: string, clientId: string) {
  return db.cAClientLink.findMany({
    where: {
      phone,
      organization: { owner: { is: { role: "CA", deletionRequestedAt: null } } },
      OR: [{ clientId }, { clientId: null, expiresAt: { gt: new Date() } }],
    },
    select: { organization: { select: { id: true, name: true } }, expiresAt: true, acceptedAt: true },
    orderBy: { invitedAt: "desc" },
  });
}

export async function acceptClientInvitation(organizationId: string, phone: string, clientId: string) {
  const now = new Date();
  const { count } = await db.cAClientLink.updateMany({
    where: { organizationId, phone, clientId: null, expiresAt: { gt: now }, organization: { owner: { is: { role: "CA", deletionRequestedAt: null } } } },
    data: { clientId, acceptedAt: now },
  });
  return count === 1;
}

export function revokeClientLink(organizationId: string, clientId: string) {
  return db.$transaction(async (tx) => {
    await tx.cAClientLink.deleteMany({ where: { organizationId, clientId, acceptedAt: { not: null } } });
    await tx.returnReview.updateMany({
      where: { reviewerOrganizationId: organizationId, userId: clientId, decision: null },
      data: { reviewerOrganizationId: null },
    });
  });
}

export function acceptedClient(organizationId: string): Prisma.UserWhereInput {
  return { role: "CLIENT", deletionRequestedAt: null, clientLinks: { some: { organizationId, acceptedAt: { not: null } } } };
}

export async function getCAClients(organizationId: string, month?: { period: string; invoiceDate: { gte: Date; lt: Date } }) {
  const clients = await db.user.findMany({
    where: acceptedClient(organizationId),
    select: {
      id: true, name: true, phone: true,
      ...(month && {
        ownedOrganization: { select: { gstin: true } },
        gstr2bStatements: { where: { period: month.period }, select: { gstin: true } },
        _count: { select: { transactions: { where: { transactionDirection: "EXPENSE", invoiceDate: month.invoiceDate } } } },
      }),
    },
    orderBy: { id: "asc" },
    take: 100,
  });
  return clients.map(({ id, name, phone, ownedOrganization, gstr2bStatements, _count }) => {
    if (!month) return { id, name, phone };
    const businessGstin = normalizeGSTIN(ownedOrganization?.gstin);
    return {
      id, name, phone,
      billCount: _count.transactions,
      hasStatement: gstr2bStatements.some(({ gstin }) => gstin === businessGstin),
    };
  });
}

async function summarizeReconciliation(clientId: string, businessGstin: string | null | undefined, period: string, tx: NonNullable<Parameters<typeof findReport>[3]>) {
  const gstin = normalizeGSTIN(businessGstin);
  if (!gstin) return null;
  try {
    const statement = await findReport(clientId, gstin, period, tx);
    return statement ? {
      status: "saved" as const,
      counts: statement.counts,
      estimatedExposure: statement.excluded.length ? null : statement.estimatedExposure,
      incompleteBooks: statement.incompleteBooks,
    } : null;
  } catch (error) {
    if (error instanceof ReconciliationInputError) return { status: "review" as const };
    throw error;
  }
}

export function getBulkReconciliation(organizationId: string, clientIds: string[], period: string) {
  return db.$transaction(async (tx) => {
    const clients = await tx.user.findMany({
      where: { id: { in: clientIds }, ...acceptedClient(organizationId) },
      select: { id: true, ownedOrganization: { select: { gstin: true } } },
      orderBy: { id: "asc" },
    });
    if (clients.length !== clientIds.length) return null;
    const results = [];
    for (const client of clients) {
      results.push({ clientId: client.id, reconciliation: await summarizeReconciliation(client.id, client.ownedOrganization?.gstin, period, tx) });
    }
    return results;
  }, { isolationLevel: "RepeatableRead", timeout: 25_000 });
}

export async function getClientSummary(organizationId: string, clientId: string, month: number, year: number, invoiceDate: { gte: Date; lt: Date }) {
  const result = await db.$transaction(async (tx) => {
    const client = await tx.user.findFirst({
      where: { id: clientId, ...acceptedClient(organizationId) },
      select: {
        ownedOrganization: { select: { gstin: true } },
        transactions: {
          where: { invoiceDate },
          select: { invoiceNumber: true, invoiceDate: true, sellerName: true, buyerName: true, grandTotal: true, totalCgst: true, totalSgst: true, totalIgst: true, itcEligible: true, transactionDirection: true },
          orderBy: { invoiceDate: "desc" },
        },
      },
    });
    if (!client) return null;
    const period = `${year}-${String(month).padStart(2, "0")}`;
    const reconciliation = await summarizeReconciliation(clientId, client.ownedOrganization?.gstin, period, tx);
    return { transactions: client.transactions, reconciliation };
  }, { isolationLevel: "RepeatableRead", timeout: 10000 });
  if (!result) return null;

  const { transactions, reconciliation } = result;
  const purchases = transactions.filter((tx) => tx.transactionDirection === "EXPENSE");
  const sales = transactions.filter((tx) => tx.transactionDirection === "INCOME");
  const tax = (tx: typeof transactions[number]) => Number(tx.totalCgst) + Number(tx.totalSgst) + Number(tx.totalIgst);
  return {
    clientId, month, year,
    billCount: purchases.length,
    saleCount: sales.length,
    totalExpenses: purchases.reduce((sum, tx) => sum + Number(tx.grandTotal), 0),
    totalSales: sales.reduce((sum, tx) => sum + Number(tx.grandTotal), 0),
    totalGST: purchases.reduce((sum, tx) => sum + tax(tx), 0),
    itcEligible: purchases.filter((tx) => tx.itcEligible).reduce((sum, tx) => sum + tax(tx), 0),
    transactions: purchases, sales, reconciliation,
  };
}
