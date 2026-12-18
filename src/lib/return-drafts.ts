import type { db } from "./db";
import { generateGSTR1, validateGstr1 } from "./gstr1";
import { computeGSTR3B } from "./gstr3b";
import { findReport } from "./purchase-reconciliation";
import { normalizeGSTIN } from "./gstr2b";

type DatabaseReader = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type DateRange = { gte: Date; lt: Date };
export class ReturnDraftLimitError extends Error {}

function checkLimit(count: number, take?: number) {
  if (take !== undefined && count >= take) throw new ReturnDraftLimitError("This month exceeds the purchase and sales record limit for review");
}

function periodKey(invoiceDate: DateRange) {
  const year = invoiceDate.gte.getUTCFullYear();
  const month = String(invoiceDate.gte.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function mapSale(t: {
  id: string; sellerGstin: string | null; buyerGstin: string | null; buyerState: string | null; buyerStateCode: string | null;
  sellerStateCode: string | null; placeOfSupplyCode: string | null; invoiceNumber: string | null; invoiceDate: Date | null; supplyType: string | null; reverseCharge: boolean;
  grandTotal: unknown; subtotal: unknown; totalCgst: unknown; totalSgst: unknown; totalIgst: unknown; totalCess: unknown; documentType: string;
  lineItems: Array<{ hsnCode: string | null; sacCode: string | null; description: string | null; taxableValue: unknown; gstRatePercent: unknown; cgstAmount: unknown; sgstAmount: unknown; igstAmount: unknown; cessAmount: unknown; quantity: unknown; unit: string | null }>;
}) {
  return {
    id: t.id,
    sellerGstin: t.sellerGstin,
    buyerGstin: t.buyerGstin,
    buyerState: t.buyerState,
    buyerStateCode: t.buyerStateCode,
    sellerStateCode: t.sellerStateCode,
    placeOfSupplyCode: t.placeOfSupplyCode,
    invoiceNumber: t.invoiceNumber,
    invoiceDate: t.invoiceDate,
    supplyType: t.supplyType,
    reverseCharge: t.reverseCharge,
    grandTotal: Number(t.grandTotal || 0),
    subtotal: Number(t.subtotal || 0),
    totalCgst: Number(t.totalCgst || 0),
    totalSgst: Number(t.totalSgst || 0),
    totalIgst: Number(t.totalIgst || 0),
    totalCess: Number(t.totalCess || 0),
    documentType: t.documentType,
    lineItems: t.lineItems.map((li) => ({
      hsnCode: li.hsnCode,
      sacCode: li.sacCode,
      description: li.description,
      taxableValue: Number(li.taxableValue || 0),
      gstRatePercent: Number(li.gstRatePercent || 0),
      cgstAmount: Number(li.cgstAmount || 0),
      sgstAmount: Number(li.sgstAmount || 0),
      igstAmount: Number(li.igstAmount || 0),
      cessAmount: Number(li.cessAmount || 0),
      quantity: Number(li.quantity || 0),
      unit: li.unit,
    })),
  };
}

export async function readGstr1(tx: DatabaseReader, userId: string, invoiceDate: DateRange, gstin: string, filingPeriod: string, take?: number) {
  const transactions = await tx.transaction.findMany({
    where: { userId, transactionDirection: "INCOME", invoiceDate },
    orderBy: { id: "asc" },
    take,
    include: { lineItems: { orderBy: { id: "asc" } } },
  });

  checkLimit(transactions.length, take);
  const mapped = transactions.map(mapSale);
  return generateGSTR1(gstin, filingPeriod, mapped);
}

export async function inspectGstr1(tx: DatabaseReader, userId: string, invoiceDate: DateRange, gstin: string, filingPeriod: string) {
  const transactions = await tx.transaction.findMany({
    where: { userId, transactionDirection: "INCOME", invoiceDate },
    orderBy: { id: "asc" },
    include: { lineItems: { orderBy: { id: "asc" } } },
  });
  const mapped = transactions.map(mapSale);
  return { json: generateGSTR1(gstin, filingPeriod, mapped), issues: validateGstr1(mapped), saleCount: mapped.length };
}

export async function readGstr3b(tx: DatabaseReader, userId: string, invoiceDate: DateRange, take?: number) {
  const transactions = await tx.transaction.findMany({
    where: { userId, invoiceDate },
    orderBy: { id: "asc" },
    take,
  });

  checkLimit(transactions.length, take);
  const mapped = transactions.map((t) => ({
    id: t.id,
    documentType: t.documentType,
    supplyType: t.supplyType,
    reverseCharge: t.reverseCharge,
    totalCgst: Number(t.totalCgst || 0),
    totalSgst: Number(t.totalSgst || 0),
    totalIgst: Number(t.totalIgst || 0),
    totalCess: Number(t.totalCess || 0),
    subtotal: Number(t.subtotal || 0),
    itcEligible: t.itcEligible,
    itcType: t.itcType,
    itcBlockedReason: t.itcBlockedReason,
    transactionDirection: t.transactionDirection,
  }));

  const sales = mapped.filter((t) => t.transactionDirection === "INCOME");
  const purchases = mapped.filter((t) => t.transactionDirection === "EXPENSE");
  const profile = await tx.organization.findFirst({ where: { ownerId: userId }, select: { gstin: true } });
  const gstin = normalizeGSTIN(profile?.gstin);
  const report = gstin ? await findReport(userId, gstin, periodKey(invoiceDate), tx as never).catch(() => null) : null;
  const matchedIds = new Set((report?.rows ?? []).flatMap((row) => row.status === "matched" ? row.books.map((book) => book.bookId).filter((id): id is string => !!id) : []));
  const confirmed = report ? purchases.filter((purchase) => matchedIds.has(purchase.id)) : [];
  const summary = computeGSTR3B(sales, report ? confirmed : []);
  const booksCredit = computeGSTR3B(sales, purchases);

  return {
    ...summary,
    creditSource: report ? "gstr2b" as const : "unconfirmed" as const,
    booksCredit: booksCredit.netITC,
    unmatchedPurchases: report ? purchases.length - confirmed.length : purchases.length,
    statementUploaded: !!report,
  };
}
