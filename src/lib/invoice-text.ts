import { classifyDocument } from "./doc-classify";
import { parseIndianDate } from "./indian-parse";
import { stateCodeFromGstin, validateGSTIN } from "./validate";

const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]\b/g;
const INVOICE_TYPES = new Set(["tax_invoice", "bill_of_supply", "credit_note", "debit_note"]);
const REJECT_TYPES = new Set(["bank_statement", "salary_slip", "upi_screenshot", "delivery_challan", "proforma"]);

function amountAfter(text: string, labels: RegExp) {
  const match = labels.exec(text);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

function invoiceNumber(text: string) {
  const match = /(?:invoice|inv|bill|credit\s*note|debit\s*note)\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-]{1,32})/i.exec(text)
    ?? /(?:invoice|inv|bill)\s*[:\-]\s*([A-Z0-9][A-Z0-9\/\-]{1,32})/i.exec(text);
  const value = match?.[1] ?? null;
  return value && !/^(invoice|number|date|no)$/i.test(value) ? value : null;
}

function invoiceDate(text: string) {
  const labeled = /(?:invoice\s*)?date\s*[:\-]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})/i.exec(text);
  if (labeled) return parseIndianDate(labeled[1]);
  const any = text.match(/\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/);
  return any ? parseIndianDate(any[1]) : null;
}

export function readInvoiceText(text: string) {
  const classification = classifyDocument(text);
  const gstins = [...text.toUpperCase().matchAll(GSTIN)].map((match) => match[0]);
  const sellerGstin = gstins.find((gstin) => validateGSTIN(gstin).valid) ?? gstins[0] ?? null;
  const buyerGstin = gstins.find((gstin) => gstin !== sellerGstin) ?? null;
  const grandTotal = amountAfter(text, /(?:grand\s*total|invoice\s*total|total\s*amount|amount\s*payable)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const subtotal = amountAfter(text, /(?:taxable\s*(?:value|amount)|sub\s*total)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const cgst = amountAfter(text, /\bcgst\b[^0-9]{0,12}([\d,]+(?:\.\d{1,2})?)/i);
  const sgst = amountAfter(text, /\bsgst\b[^0-9]{0,12}([\d,]+(?:\.\d{1,2})?)/i);
  const igst = amountAfter(text, /\bigst\b[^0-9]{0,12}([\d,]+(?:\.\d{1,2})?)/i);
  const totalTax = [cgst, sgst, igst].every((value) => value == null) ? null : (cgst ?? 0) + (sgst ?? 0) + (igst ?? 0);
  const number = invoiceNumber(text);
  const date = invoiceDate(text);
  const extraction = {
    seller: {
      name: null, gstin: sellerGstin, pan: null, address: null, city: null,
      state: null, state_code: stateCodeFromGstin(sellerGstin), phone: null,
    },
    buyer: {
      name: null, gstin: buyerGstin, pan: null, state: null, state_code: stateCodeFromGstin(buyerGstin),
    },
    invoice_number: number,
    invoice_date: date,
    due_date: null,
    financial_year: null,
    place_of_supply: null,
    place_of_supply_code: stateCodeFromGstin(buyerGstin),
    irn: null, ack_number: null, ack_date: null, ewb_number: null,
    reverse_charge: /reverse\s*charge/i.test(text),
    line_items: [],
    totals: {
      subtotal, total_discount: null, total_cgst: cgst, total_sgst: sgst, total_igst: igst,
      total_cess: null, total_tax: totalTax, round_off: null, grand_total: grandTotal,
    },
    payment: { mode: null, bank_name: null, ifsc: null, upi_id: null },
    tds: { applicable: false, section: null, amount: null },
    tcs: { applicable: false, section: null, amount: null },
    suggested_category: classification.category === "other" ? null : classification.category.replaceAll("_", " "),
  };
  const taxAgrees = grandTotal != null && (
    (subtotal != null && totalTax != null && Math.abs(subtotal + totalTax - grandTotal) <= 1) ||
    (subtotal == null && totalTax == null)
  );
  const complete = INVOICE_TYPES.has(classification.documentType) && !!number && !!date && grandTotal != null &&
    taxAgrees && (classification.documentType === "bill_of_supply" || (!!sellerGstin && validateGSTIN(sellerGstin).valid));
  return {
    classification: {
      document_type: classification.documentType,
      language: "en",
      confidence: classification.documentTypeConfidence,
    },
    extraction,
    complete,
    reject: REJECT_TYPES.has(classification.documentType) && classification.documentTypeConfidence >= 0.6,
    usableText: text.trim().length >= 40,
  };
}

const GST_RATES = [0, 5, 18, 40];

function nearestGstRate(subtotal: number | null, tax: number | null) {
  if (subtotal == null || tax == null || subtotal <= 0) return 18;
  const raw = tax / subtotal * 100;
  return GST_RATES.reduce((best, rate) => Math.abs(rate - raw) < Math.abs(best - raw) ? rate : best);
}

export function readBuyScan(text: string) {
  const bill = readInvoiceText(text);
  const mrp = amountAfter(text, /(?:mrp|price|amount)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const subtotal = bill.extraction.totals.subtotal;
  const tax = bill.extraction.totals.total_tax;
  const grand = bill.extraction.totals.grand_total;
  const includesGst = subtotal == null && grand == null && mrp != null;
  const basePrice = subtotal ?? (grand != null && tax != null ? grand - tax : null) ?? mrp ?? grand;
  const gstin = bill.extraction.seller.gstin;
  return {
    itemCategory: bill.extraction.suggested_category || text.split(/\n/).map((line) => line.trim()).find((line) => line.length >= 3 && line.length <= 60 && !/^(tax\s*invoice|invoice|bill of supply|receipt|cash memo|gstin)\b/i.test(line) && !/gstin|invoice\s*(no|date)|taxable|grand total|cgst|sgst|igst/i.test(line)) || "scanned item",
    documentType: bill.classification.document_type,
    sellerGstin: gstin,
    sellerGstinValid: gstin ? validateGSTIN(gstin).valid : false,
    basePrice,
    gstRate: nearestGstRate(subtotal, tax),
    includesGst,
    paidAmount: grand ?? mrp,
    usableText: bill.usableText,
  };
}
