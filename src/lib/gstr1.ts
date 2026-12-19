/**
 * GSTR-1 JSON for the GSTN Returns Offline Tool.
 * B2B, B2CL, B2CS, CDNR, CDNUR, Table 12 HSN (B2B/B2C from May 2025) and Table 13 documents issued.
 */

import { isGstStateCode, stateCodeFromGstin, validateGSTIN } from "./validate";

interface Transaction {
  id: string;
  sellerGstin: string | null;
  buyerGstin: string | null;
  buyerState: string | null;
  buyerStateCode: string | null;
  sellerStateCode: string | null;
  placeOfSupplyCode?: string | null;
  invoiceNumber: string | null;
  invoiceDate: Date | null;
  supplyType: string | null;
  reverseCharge: boolean;
  grandTotal: number;
  subtotal: number;
  totalCgst: number | null;
  totalSgst: number | null;
  totalIgst: number | null;
  totalCess: number | null;
  documentType: string;
  lineItems: LineItem[];
}

interface LineItem {
  hsnCode: string | null;
  sacCode: string | null;
  description?: string | null;
  taxableValue: number;
  gstRatePercent: number;
  cgstAmount: number | null;
  sgstAmount: number | null;
  igstAmount: number | null;
  cessAmount: number | null;
  quantity: number | null;
  unit: string | null;
}

type InvoiceType = "B2B" | "B2CL" | "B2CS" | "CDNR" | "CDNUR";
export type Gstr1Issue = { invoice: string; field: string; message: string };

function classifyInvoice(txn: Transaction, b2cLargeThreshold: number): InvoiceType {
  const isCreditNote = txn.documentType === "CREDIT_NOTE" || txn.documentType === "DEBIT_NOTE";
  if (isCreditNote) {
    return txn.buyerGstin ? "CDNR" : "CDNUR";
  }
  if (txn.buyerGstin) return "B2B";
  const isInterState = txn.supplyType === "INTER_STATE";
  if (isInterState && txn.grandTotal > b2cLargeThreshold) return "B2CL";
  return "B2CS";
}

function posOf(txn: Transaction) {
  if (txn.placeOfSupplyCode) return txn.placeOfSupplyCode;
  if (txn.buyerStateCode) return txn.buyerStateCode;
  const customerState = stateCodeFromGstin(txn.buyerGstin);
  if (customerState) return customerState;
  if (txn.supplyType === "INTER_STATE" || txn.totalIgst) return "";
  return txn.sellerStateCode || stateCodeFromGstin(txn.sellerGstin) || "";
}

function hsnOf(item: LineItem) {
  return (item.hsnCode || item.sacCode || "").replace(/\s/g, "");
}

function validHsn(code: string) {
  return /^(?:\d{4}|\d{6}|\d{8})$/.test(code) && !/^0+$/.test(code);
}

export function validateGstr1(transactions: Transaction[]): Gstr1Issue[] {
  const issues: Gstr1Issue[] = [];
  for (const txn of transactions) {
    const invoice = txn.invoiceNumber || "a sale with no invoice number";
    if (!txn.invoiceNumber) issues.push({ invoice, field: "invoiceNumber", message: "Every sale needs an invoice number." });
    if (!txn.invoiceDate) issues.push({ invoice, field: "invoiceDate", message: `${invoice} has no invoice date.` });
    const pos = posOf(txn);
    const sellerState = txn.sellerStateCode || stateCodeFromGstin(txn.sellerGstin);
    if (!isGstStateCode(pos)) {
      issues.push({ invoice, field: "placeOfSupply", message: `${invoice} needs a valid place-of-supply state code.` });
    } else if (sellerState && (txn.supplyType === "INTER_STATE" || txn.supplyType === "INTRA_STATE")) {
      const inter = sellerState !== pos;
      if (inter !== (txn.supplyType === "INTER_STATE") ||
          (inter ? txn.totalCgst || txn.totalSgst : txn.totalIgst)) {
        issues.push({ invoice, field: "placeOfSupply", message: `${invoice}: check the place of supply and whether the tax is IGST or CGST and SGST.` });
      }
    }
    if (txn.buyerGstin && !validateGSTIN(txn.buyerGstin).valid) issues.push({ invoice, field: "buyerGstin", message: `${invoice} has an invalid customer GST number.` });
    if (!txn.lineItems.length) issues.push({ invoice, field: "lineItems", message: `${invoice} has no items, so the HSN summary cannot be built.` });
    else if ([
      ["taxableValue", txn.subtotal], ["cgstAmount", txn.totalCgst], ["sgstAmount", txn.totalSgst],
      ["igstAmount", txn.totalIgst], ["cessAmount", txn.totalCess],
    ].some(([field, total]) => Math.abs(txn.lineItems.reduce((sum, item) => sum + Number(item[field as keyof LineItem] || 0), 0) - Number(total)) > 0.01)) {
      issues.push({ invoice, field: "lineItems", message: `${invoice}: the item values or taxes do not add up to the invoice totals.` });
    }
    for (const item of txn.lineItems) {
      const hsn = hsnOf(item);
      if (!validHsn(hsn)) issues.push({ invoice, field: "hsn", message: `${invoice} has a missing or invalid HSN/SAC code.` });
    }
  }
  return issues;
}

export function generateGSTR1(
  gstin: string,
  filingPeriod: string,
  transactions: Transaction[]
) {
  const sortablePeriod = `${filingPeriod.slice(2)}${filingPeriod.slice(0, 2)}`;
  const b2cLargeThreshold = sortablePeriod >= "202408" ? 100_000 : 250_000;
  const grouped = groupBy(transactions, (transaction) => classifyInvoice(transaction, b2cLargeThreshold));
  const b2b = buildB2B(grouped.B2B ?? []);
  const b2cl = buildB2CL(grouped.B2CL ?? []);
  const b2cs = buildB2CS(grouped.B2CS ?? []);
  const cdnr = buildCDNR(grouped.CDNR ?? []);
  const cdnur = buildCDNUR(grouped.CDNUR ?? []);
  const hsn = buildHSNSummary(transactions, sortablePeriod >= "202505");
  const doc_issue = buildDocumentsIssued(transactions);

  const grandTotal = transactions.reduce((s, t) => s + t.grandTotal, 0);

  return {
    gstin,
    fp: filingPeriod,
    version: sortablePeriod >= "202505" ? "GST3.2.4" : "GST3.0.4",
    hash: "hash",
    gt: grandTotal,
    cur_gt: grandTotal,
    b2b,
    b2cl,
    b2cs,
    cdnr,
    cdnur,
    hsn,
    doc_issue,
  };
}

function buildB2B(txns: Transaction[]) {
  const grouped = groupBy(txns, (t) => t.buyerGstin!);
  return Object.entries(grouped).map(([ctin, invoices]) => ({
    ctin,
    inv: invoices.map((t) => ({
      inum: t.invoiceNumber || "",
      idt: formatDate(t.invoiceDate),
      val: t.grandTotal,
      pos: posOf(t),
      rchrg: t.reverseCharge ? "Y" : "N",
      inv_typ: "R",
      itms: buildItems(t.lineItems),
    })),
  }));
}

function buildB2CL(txns: Transaction[]) {
  const grouped = groupBy(txns, (t) => posOf(t));
  return Object.entries(grouped).map(([pos, invoices]) => ({
    pos,
    inv: invoices.map((t) => ({
      inum: t.invoiceNumber || "",
      idt: formatDate(t.invoiceDate),
      val: t.grandTotal,
      itms: buildItems(t.lineItems),
    })),
  }));
}

function buildB2CS(txns: Transaction[]) {
  const agg: Record<string, { pos: string; rt: number; typ: string; txval: number; iamt: number; camt: number; samt: number; csamt: number }> = Object.create(null);
  for (const t of txns) {
    for (const item of t.lineItems) {
      const pos = posOf(t);
      const rt = item.gstRatePercent || 0;
      const typ = "OE";
      const key = `${pos}_${rt}_${typ}`;
      if (!agg[key]) agg[key] = { pos, rt, typ, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
      agg[key].txval += item.taxableValue || 0;
      agg[key].iamt += item.igstAmount || 0;
      agg[key].camt += item.cgstAmount || 0;
      agg[key].samt += item.sgstAmount || 0;
      agg[key].csamt += item.cessAmount || 0;
    }
  }
  return Object.values(agg).map((row) => ({
    ...row,
    txval: round(row.txval), iamt: round(row.iamt), camt: round(row.camt), samt: round(row.samt), csamt: round(row.csamt),
  }));
}

function buildCDNR(txns: Transaction[]) {
  const grouped = groupBy(txns, (t) => t.buyerGstin!);
  return Object.entries(grouped).map(([ctin, notes]) => ({
    ctin,
    nt: notes.map((t) => ({
      ntty: t.documentType === "CREDIT_NOTE" ? "C" : "D",
      nt_num: t.invoiceNumber || "",
      nt_dt: formatDate(t.invoiceDate),
      val: t.grandTotal,
      pos: posOf(t),
      rchrg: t.reverseCharge ? "Y" : "N",
      inv_typ: "R",
      itms: buildItems(t.lineItems),
    })),
  }));
}

function buildCDNUR(txns: Transaction[]) {
  return txns.map((t) => ({
    ntty: t.documentType === "CREDIT_NOTE" ? "C" : "D",
    nt_num: t.invoiceNumber || "",
    nt_dt: formatDate(t.invoiceDate),
    val: t.grandTotal,
    typ: t.supplyType === "INTER_STATE" ? "B2CL" : "B2CS",
    itms: buildItems(t.lineItems),
  }));
}

type HsnRow = { hsn: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number };

function addHsn(agg: Record<string, HsnRow>, item: LineItem) {
  const hsn = hsnOf(item) || "0000";
  const rt = item.gstRatePercent || 0;
  const key = `${hsn}|${rt}`;
  const service = hsn.startsWith("99");
  if (!agg[key]) {
    agg[key] = { hsn, desc: item.description?.slice(0, 30) || "", uqc: service ? "NA" : (item.unit || "NOS"), qty: 0, rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
  }
  if (!service) agg[key].qty += item.quantity || 1;
  else agg[key].qty = 0;
  agg[key].txval += item.taxableValue || 0;
  agg[key].iamt += item.igstAmount || 0;
  agg[key].camt += item.cgstAmount || 0;
  agg[key].samt += item.sgstAmount || 0;
  agg[key].csamt += item.cessAmount || 0;
}

function hsnRows(agg: Record<string, HsnRow>, withValue: boolean) {
  let num = 0;
  return Object.values(agg).map((h) => ({
    hsn_sc: h.hsn,
    num: ++num,
    desc: h.desc,
    uqc: h.uqc,
    qty: round(h.qty),
    rt: h.rt,
    ...(withValue ? { val: round(h.txval + h.iamt + h.camt + h.samt + h.csamt) } : {}),
    txval: round(h.txval),
    iamt: round(h.iamt),
    camt: round(h.camt),
    samt: round(h.samt),
    csamt: round(h.csamt),
  }));
}

function buildHSNSummary(txns: Transaction[], bifurcated: boolean) {
  const b2b: Record<string, HsnRow> = Object.create(null);
  const b2c: Record<string, HsnRow> = Object.create(null);
  const all: Record<string, HsnRow> = Object.create(null);
  for (const t of txns) {
    const registered = !!t.buyerGstin;
    for (const item of t.lineItems) {
      addHsn(all, item);
      addHsn(registered ? b2b : b2c, item);
    }
  }
  if (bifurcated) {
    return {
      ...(Object.keys(b2b).length ? { hsn_b2b: hsnRows(b2b, false) } : {}),
      ...(Object.keys(b2c).length ? { hsn_b2c: hsnRows(b2c, false) } : {}),
    };
  }
  return { data: hsnRows(all, true) };
}

function invoiceParts(value: string) {
  const match = /^(.*?)(\d+)$/.exec(value.trim());
  if (!match) return null;
  return { prefix: match[1], digits: match[2], num: Number(match[2]), raw: value };
}

function series(numbers: string[]) {
  const unique = [...new Set(numbers.filter(Boolean))];
  if (!unique.length) return [];
  const parsed = unique.map((value) => ({ value, parts: invoiceParts(value) }));
  parsed.sort((a, b) => a.value.localeCompare(b.value, "en", { numeric: true }));
  const groups: { from: string; to: string; prefix: string; width: number; end: number; count: number }[] = [];
  for (const item of parsed) {
    const last = groups[groups.length - 1];
    if (item.parts && last && last.prefix === item.parts.prefix && last.width === item.parts.digits.length && item.parts.num === last.end + 1) {
      last.to = item.value;
      last.end = item.parts.num;
      last.count += 1;
      continue;
    }
    groups.push({
      from: item.value,
      to: item.value,
      prefix: item.parts?.prefix ?? item.value,
      width: item.parts?.digits.length ?? 0,
      end: item.parts?.num ?? Number.NaN,
      count: 1,
    });
  }
  return groups.map((group, index) => ({ num: index + 1, from: group.from, to: group.to, totnum: group.count, cancel: 0, net_issue: group.count }));
}

function buildDocumentsIssued(txns: Transaction[]) {
  const invoices = txns.filter((t) => t.documentType !== "CREDIT_NOTE" && t.documentType !== "DEBIT_NOTE").map((t) => t.invoiceNumber || "");
  const debit = txns.filter((t) => t.documentType === "DEBIT_NOTE").map((t) => t.invoiceNumber || "");
  const credit = txns.filter((t) => t.documentType === "CREDIT_NOTE").map((t) => t.invoiceNumber || "");
  const doc_det = [];
  if (invoices.length) doc_det.push({ doc_num: 1, docs: series(invoices) });
  if (debit.length) doc_det.push({ doc_num: 4, docs: series(debit) });
  if (credit.length) doc_det.push({ doc_num: 5, docs: series(credit) });
  return { doc_det };
}

function buildItems(items: LineItem[]) {
  return items.map((item, i) => ({
    num: i + 1,
    itm_det: {
      txval: round(item.taxableValue),
      rt: item.gstRatePercent || 0,
      iamt: round(item.igstAmount || 0),
      camt: round(item.cgstAmount || 0),
      samt: round(item.sgstAmount || 0),
      csamt: round(item.cessAmount || 0),
    },
  }));
}

function formatDate(d: Date | null): string {
  if (!d) return "";
  const date = new Date(d);
  return `${String(date.getUTCDate()).padStart(2, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${date.getUTCFullYear()}`;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function groupBy<T>(arr: T[], fn: (item: T) => string): Record<string, T[]> {
  const result: Record<string, T[]> = Object.create(null);
  for (const item of arr) {
    const key = fn(item);
    if (!result[key]) result[key] = [];
    result[key].push(item);
  }
  return result;
}
