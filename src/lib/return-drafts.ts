import type { db } from "./db";
import { generateGSTR1 } from "./gstr1";
import { computeGSTR3B } from "./gstr3b";

type DatabaseReader = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type DateRange = { gte: Date; lt: Date };
export class ReturnDraftLimitError extends Error {}

function checkLimit(count: number, take?: number) {
  if (take !== undefined && count >= take) throw new ReturnDraftLimitError("This month exceeds the purchase and sales record limit for review");
}

export async function readGstr1(tx: DatabaseReader, userId: string, invoiceDate: DateRange, gstin: string, filingPeriod: string, take?: number) {
  const transactions = await tx.transaction.findMany({
    where: { userId, transactionDirection: "INCOME", invoiceDate },
    orderBy: { id: "asc" },
    take,
    include: { lineItems: { orderBy: { id: "asc" } } },
  });

  checkLimit(transactions.length, take);
  const mapped = transactions.map((t) => ({
    id: t.id,
    sellerGstin: t.sellerGstin,
    buyerGstin: t.buyerGstin,
    buyerState: t.buyerState,
    buyerStateCode: t.buyerStateCode,
    sellerStateCode: t.sellerStateCode,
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
      taxableValue: Number(li.taxableValue || 0),
      gstRatePercent: Number(li.gstRatePercent || 0),
      cgstAmount: Number(li.cgstAmount || 0),
      sgstAmount: Number(li.sgstAmount || 0),
      igstAmount: Number(li.igstAmount || 0),
      cessAmount: Number(li.cessAmount || 0),
      quantity: Number(li.quantity || 0),
      unit: li.unit,
    })),
  }));

  return generateGSTR1(gstin, filingPeriod, mapped);
}

export async function readGstr3b(tx: DatabaseReader, userId: string, invoiceDate: DateRange, take?: number) {
  const transactions = await tx.transaction.findMany({
    where: { userId, invoiceDate },
    orderBy: { id: "asc" },
    take,
  });

  checkLimit(transactions.length, take);
  const mapped = transactions.map((t) => ({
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
  return computeGSTR3B(sales, purchases);
}
