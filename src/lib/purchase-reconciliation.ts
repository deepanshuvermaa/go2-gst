import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { resolveVendorFollowUps } from "./vendor-follow-ups";
import {
  amountInPaise, financialYearKey, MAX_RECON_ROWS, normalizeGSTIN, normalizeReference,
  ReconciliationInputError, reconcileStatement, signedAmounts, type ReconDocument, type Statement,
} from "./gstr2b";

const bookColumns = {
  id: true, documentType: true, sellerGstin: true, sellerName: true, invoiceNumber: true, invoiceDate: true,
  subtotal: true, totalCgst: true, totalSgst: true, totalIgst: true, totalCess: true, itcEligible: true, reverseCharge: true,
} as const satisfies Prisma.TransactionSelect;
type Purchase = Prisma.TransactionGetPayload<{ select: typeof bookColumns }>;
type PurchaseReader = {
  transaction: {
    findMany(args: Prisma.TransactionFindManyArgs & { select: typeof bookColumns }): PromiseLike<Purchase[]>;
  };
};
type ReconciliationDatabase = PurchaseReader & Pick<typeof db, "gstr2bStatement">;

function toDocument(row: Purchase): ReconDocument | null {
  const gstin = normalizeGSTIN(row.sellerGstin);
  const reference = normalizeReference(row.invoiceNumber);
  const hasTaxHeads = [row.totalCgst, row.totalSgst, row.totalIgst, row.totalCess].some((value) => value !== null);
  if (!gstin || !reference || !row.invoiceDate || row.subtotal === null || !hasTaxHeads) return null;
  const kind = row.documentType === "CREDIT_NOTE" ? "credit" : row.documentType === "DEBIT_NOTE" ? "debit" : "invoice";
  const paise = (value: Prisma.Decimal | null) => value === null ? 0 : amountInPaise(value.toFixed(2));
  const amounts = {
    taxable: paise(row.subtotal), cgst: paise(row.totalCgst), sgst: paise(row.totalSgst),
    igst: paise(row.totalIgst), cess: paise(row.totalCess),
  };
  if (kind !== "credit" && Object.values(amounts).some((value) => value < 0)) return null;
  return {
    gstin, reference, date: row.invoiceDate.toISOString().slice(0, 10), kind,
    amounts: signedAmounts(amounts, kind),
    eligible: row.itcEligible, reverseCharge: row.reverseCharge, bookId: row.id, vendor: row.sellerName,
  };
}

async function buildReport(client: PurchaseReader, userId: string, statement: Statement) {
  const [year, month] = statement.period.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const suppliers = [...new Set(statement.documents.map((row) => row.gstin))];
  const years = [...new Set(statement.documents.map((row) => financialYearKey(row.date)))];
  const candidates: Prisma.TransactionWhereInput[] = [{ invoiceDate: { gte: start, lt: end } }];
  if (suppliers.length) {
    candidates.push({
      sellerGstin: { in: suppliers, mode: "insensitive" },
      invoiceDate: {
        gte: new Date(Date.UTC(Math.min(...years), 3, 1)),
        lt: new Date(Date.UTC(Math.max(...years) + 1, 3, 1)),
      },
    });
  }
  const rows = await client.transaction.findMany({
    where: {
      userId, transactionDirection: "EXPENSE", documentType: { in: ["TAX_INVOICE", "CREDIT_NOTE", "DEBIT_NOTE"] },
      AND: [
        { OR: [{ buyerGstin: null }, { buyerGstin: { equals: statement.gstin, mode: "insensitive" } }] },
        { OR: candidates },
      ],
    },
    select: bookColumns,
    orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
    take: MAX_RECON_ROWS + 1,
  });
  if (rows.length > MAX_RECON_ROWS) throw new ReconciliationInputError("This reconciliation exceeds the 10,000 purchase document limit");
  const books: ReconDocument[] = [];
  let incompleteBooks = 0;
  for (const row of rows) {
    const item = toDocument(row);
    if (item) books.push(item);
    else if (row.invoiceDate && row.invoiceDate >= start && row.invoiceDate < end) incompleteBooks++;
  }
  return reconcileStatement(statement, books, incompleteBooks);
}

export async function saveStatement(userId: string, statement: Statement) {
  return db.$transaction(async (tx) => {
    const report = await buildReport(tx, userId, statement);
    const { gstin, period, documents, excluded } = statement;
    await tx.gstr2bStatement.upsert({
      where: { userId_gstin_period: { userId, gstin, period } },
      create: { userId, gstin, period, documents, excluded },
      update: { documents, excluded, importedAt: new Date() },
    });
    await resolveVendorFollowUps(tx, userId, report);
    return report;
  });
}

export async function findReport(userId: string, gstin: string, period: string, client: ReconciliationDatabase = db) {
  const saved = await client.gstr2bStatement.findUnique({ where: { userId_gstin_period: { userId, gstin, period } } });
  if (!saved) return null;
  return buildReport(client, userId, {
    gstin: saved.gstin, period: saved.period,
    documents: saved.documents as ReconDocument[],
    excluded: saved.excluded as string[],
  });
}
