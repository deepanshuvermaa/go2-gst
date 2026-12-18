import type { Direction, Prisma, SupplyType } from "@prisma/client";
import { db } from "./db";
import { parseIndianDate } from "./indian-parse";
import { validateGSTIN } from "./validate";

export class BillError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const money = (value: unknown) => {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

const text = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().slice(0, max) || null : null);

export function duplicateWhere(userId: string, input: {
  transactionDirection: Direction;
  invoiceNumber?: string | null;
  sellerGstin?: string | null;
  sellerName?: string | null;
  buyerGstin?: string | null;
  excludeId?: string;
}): Prisma.TransactionWhereInput | null {
  const invoiceNumber = input.invoiceNumber?.trim();
  if (!invoiceNumber) return null;
  if (input.transactionDirection === "INCOME") {
    return { userId, transactionDirection: "INCOME", invoiceNumber: { equals: invoiceNumber, mode: "insensitive" }, ...(input.excludeId ? { id: { not: input.excludeId } } : {}) };
  }
  const sellerGstin = input.sellerGstin?.trim().toUpperCase();
  const sellerName = input.sellerName?.trim();
  if (!sellerGstin && !sellerName) return null;
  return {
    userId,
    transactionDirection: "EXPENSE",
    invoiceNumber: { equals: invoiceNumber, mode: "insensitive" },
    ...(sellerGstin
      ? { sellerGstin: { equals: sellerGstin, mode: "insensitive" } }
      : { sellerGstin: null, sellerName: { equals: sellerName, mode: "insensitive" } }),
    ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
  };
}

export async function findDuplicateBill(userId: string, input: Parameters<typeof duplicateWhere>[1]) {
  const where = duplicateWhere(userId, input);
  if (!where) return null;
  return db.transaction.findFirst({ where, select: { id: true, invoiceNumber: true, sellerName: true, grandTotal: true } });
}

type LineInput = {
  description?: unknown;
  hsnCode?: unknown;
  quantity?: unknown;
  unit?: unknown;
  taxableValue?: unknown;
  gstRatePercent?: unknown;
  cgstAmount?: unknown;
  sgstAmount?: unknown;
  igstAmount?: unknown;
};

export function parseBillPatch(body: Record<string, unknown>) {
  const invoiceDate = body.invoiceDate === null ? null : parseIndianDate(body.invoiceDate) ?? (typeof body.invoiceDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(body.invoiceDate) ? body.invoiceDate.slice(0, 10) : undefined);
  if (body.invoiceDate !== undefined && body.invoiceDate !== null && !invoiceDate) throw new BillError("Enter a valid bill date");
  const direction: Direction | undefined = body.transactionDirection === "INCOME" || body.transactionDirection === "EXPENSE" ? body.transactionDirection : undefined;
  const supplyType = typeof body.supplyType === "string" && ["INTRA_STATE", "INTER_STATE", "EXPORT", "SEZ_WITH_PAYMENT", "SEZ_WITHOUT_PAYMENT"].includes(body.supplyType)
    ? body.supplyType as SupplyType : undefined;
  const gstin = (value: unknown) => {
    const raw = text(value, 15)?.toUpperCase() ?? null;
    if (raw && !validateGSTIN(raw).valid) throw new BillError("That GST number is not valid");
    return raw;
  };

  return {
    invoiceNumber: body.invoiceNumber === undefined ? undefined : text(body.invoiceNumber, 64),
    invoiceDate: invoiceDate === undefined ? undefined : invoiceDate ? new Date(`${invoiceDate}T00:00:00.000Z`) : null,
    sellerName: body.sellerName === undefined ? undefined : text(body.sellerName),
    sellerGstin: body.sellerGstin === undefined ? undefined : gstin(body.sellerGstin),
    sellerState: body.sellerState === undefined ? undefined : text(body.sellerState, 80),
    sellerStateCode: body.sellerStateCode === undefined ? undefined : text(body.sellerStateCode, 2),
    buyerName: body.buyerName === undefined ? undefined : text(body.buyerName),
    buyerGstin: body.buyerGstin === undefined ? undefined : gstin(body.buyerGstin),
    buyerState: body.buyerState === undefined ? undefined : text(body.buyerState, 80),
    buyerStateCode: body.buyerStateCode === undefined ? undefined : text(body.buyerStateCode, 2),
    placeOfSupplyCode: body.placeOfSupplyCode === undefined ? undefined : text(body.placeOfSupplyCode, 2),
    supplyType,
    reverseCharge: typeof body.reverseCharge === "boolean" ? body.reverseCharge : undefined,
    transactionDirection: direction,
    itcEligible: typeof body.itcEligible === "boolean" ? body.itcEligible : undefined,
    category: body.category === undefined ? undefined : text(body.category, 80),
    subtotal: body.subtotal === undefined ? undefined : money(body.subtotal),
    totalCgst: body.totalCgst === undefined ? undefined : money(body.totalCgst),
    totalSgst: body.totalSgst === undefined ? undefined : money(body.totalSgst),
    totalIgst: body.totalIgst === undefined ? undefined : money(body.totalIgst),
    totalCess: body.totalCess === undefined ? undefined : money(body.totalCess),
    totalTax: body.totalTax === undefined ? undefined : money(body.totalTax),
    grandTotal: body.grandTotal === undefined ? undefined : money(body.grandTotal),
    lineItems: Array.isArray(body.lineItems) ? body.lineItems as LineInput[] : undefined,
  };
}

export function lineItemCreate(items: LineInput[]) {
  return items.slice(0, 50).map((item, index) => {
    const taxable = money(item.taxableValue) ?? 0;
    const rate = money(item.gstRatePercent) ?? 0;
    const cgst = money(item.cgstAmount);
    const sgst = money(item.sgstAmount);
    const igst = money(item.igstAmount);
    return {
      slNo: index + 1,
      description: text(item.description, 200),
      hsnCode: text(item.hsnCode, 8),
      quantity: money(item.quantity) ?? 1,
      unit: text(item.unit, 12) ?? "NOS",
      taxableValue: taxable,
      gstRatePercent: rate,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      lineTotal: taxable + (cgst ?? 0) + (sgst ?? 0) + (igst ?? 0),
    };
  });
}
