import type { Direction, Prisma, SupplyType } from "@prisma/client";
import { db } from "./db";
import { parseIndianDate, readDecimal } from "./indian-parse";
import { isGstStateCode, validateGSTIN } from "./validate";

export class BillError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const money = (value: unknown, decimals = 2) => {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const n = readDecimal(value) ?? NaN;
  const scaled = Math.round(n * 10 ** decimals);
  if (!Number.isSafeInteger(scaled) || Math.abs(scaled) >= 1e12) throw new BillError("Enter a valid amount or quantity. No changes were saved.");
  return scaled / 10 ** decimals;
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
  id?: unknown;
  description?: unknown;
  hsnCode?: unknown;
  quantity?: unknown;
  unit?: unknown;
  taxableValue?: unknown;
  gstRatePercent?: unknown;
  cgstAmount?: unknown;
  sgstAmount?: unknown;
  igstAmount?: unknown;
  cessAmount?: unknown;
  unitPrice?: unknown;
  sacCode?: unknown;
  productType?: unknown;
};

export function parseBillPatch(body: Record<string, unknown>) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BillError("Enter bill details.");
  if (body.lineItems !== undefined && !Array.isArray(body.lineItems)) throw new BillError("Check the items on this bill.");
  const invoiceDate = body.invoiceDate === undefined ? undefined : parseIndianDate(body.invoiceDate);
  if (body.invoiceDate !== undefined && body.invoiceDate !== null && !invoiceDate) throw new BillError("Enter a valid bill date");
  const direction: Direction | undefined = body.transactionDirection === "INCOME" || body.transactionDirection === "EXPENSE" ? body.transactionDirection : undefined;
  const supplyType = typeof body.supplyType === "string" && ["INTRA_STATE", "INTER_STATE", "EXPORT", "SEZ_WITH_PAYMENT", "SEZ_WITHOUT_PAYMENT"].includes(body.supplyType)
    ? body.supplyType as SupplyType : undefined;
  const gstin = (value: unknown) => {
    const raw = text(value, 16)?.toUpperCase() ?? null;
    if (raw && !validateGSTIN(raw).valid) throw new BillError("That GST number is not valid");
    return raw;
  };
  const state = (value: unknown) => {
    if (value === undefined) return undefined;
    const code = text(value, 3)?.padStart(2, "0") || null;
    if (code && !isGstStateCode(code)) throw new BillError("Enter a valid GST state code");
    return code;
  };

  return {
    invoiceNumber: body.invoiceNumber === undefined ? undefined : text(body.invoiceNumber, 64),
    invoiceDate: invoiceDate === undefined ? undefined : invoiceDate ? new Date(`${invoiceDate}T00:00:00.000Z`) : null,
    sellerName: body.sellerName === undefined ? undefined : text(body.sellerName),
    sellerGstin: body.sellerGstin === undefined ? undefined : gstin(body.sellerGstin),
    sellerState: body.sellerState === undefined ? undefined : text(body.sellerState, 80),
    sellerStateCode: state(body.sellerStateCode),
    buyerName: body.buyerName === undefined ? undefined : text(body.buyerName),
    buyerGstin: body.buyerGstin === undefined ? undefined : gstin(body.buyerGstin),
    buyerState: body.buyerState === undefined ? undefined : text(body.buyerState, 80),
    buyerStateCode: state(body.buyerStateCode),
    placeOfSupplyCode: state(body.placeOfSupplyCode),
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
  if (items.length > 500) throw new BillError("A bill can have at most 500 items. No changes were saved.");
  return items.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new BillError(`Check item ${index + 1}.`);
    const taxable = money(item.taxableValue) ?? 0;
    const rate = money(item.gstRatePercent) ?? 0;
    if (rate < 0 || rate > 100) throw new BillError(`Check the GST rate on item ${index + 1}.`);
    const cgst = money(item.cgstAmount);
    const sgst = money(item.sgstAmount);
    const igst = money(item.igstAmount);
    const cess = money(item.cessAmount);
    return {
      slNo: index + 1,
      description: text(item.description, 200),
      hsnCode: text(item.hsnCode, 8),
      sacCode: text(item.sacCode, 8),
      productType: item.productType === "SERVICES" ? "SERVICES" as const : "GOODS" as const,
      unitPrice: money(item.unitPrice),
      quantity: money(item.quantity, 4) ?? 1,
      unit: text(item.unit, 12) ?? "NOS",
      taxableValue: taxable,
      gstRatePercent: rate,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      cessAmount: cess,
      lineTotal: taxable + (cgst ?? 0) + (sgst ?? 0) + (igst ?? 0) + (cess ?? 0),
    };
  });
}
