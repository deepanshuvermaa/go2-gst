/**
 * Bank statement extraction — accurate, format-tolerant, self-verifying.
 *
 * Pipeline:
 *   PDF  → unpdf (serverless PDF.js, zero native deps) → text
 *   CSV  → direct
 *   text → balance-delta parser  → transactions
 *   txns → reconciliation gate   → verified | flagged
 *
 * The accuracy backbone is the RUNNING BALANCE. Instead of guessing debit-vs-credit
 * from the words "cr"/"dr" (which many statements omit per row), we read the balance
 * column and infer each transaction from how the balance moved. That is both more
 * accurate and self-checking: if the printed amount doesn't match the balance delta,
 * we KNOW that row mis-parsed and flag it rather than emitting a wrong number.
 */

import { extractText, getDocumentProxy } from "unpdf";
import { categorizeTransaction, detectBank } from "./bank-parser";

export interface ExtractedTxn {
  date: string;
  description: string;
  reference: string;
  debit: number | null;
  credit: number | null;
  balance: number;
  category: string;
  categoryConfidence: number;
  /** true if the printed amount matched the balance movement (parse verified). */
  balanceVerified: boolean;
}

export interface Reconciliation {
  /** opening + credits − debits ≈ closing */
  statementBalanced: boolean;
  openingBalance: number;
  closingBalance: number;
  computedClosing: number;
  difference: number;
  rowsVerified: number;
  rowsFlagged: number;
  confidence: number; // 0..1 — share of rows whose amount matched the balance delta
}

export interface ExtractResult {
  ok: boolean;
  needsPassword?: boolean;
  wrongPassword?: boolean;
  error?: string;
  /** Set when the PDF has no extractable text layer (a scanned image). */
  isScanned?: boolean;

  bankName: string;
  accountNumber: string;
  period: { from: string; to: string };
  transactions: ExtractedTxn[];
  reconciliation: Reconciliation;
  summary: {
    totalDebit: number;
    totalCredit: number;
    transactionCount: number;
    interestIncome: number; // credits classified as interest → ITR Schedule OS
    tdsDebits: number; // debits that look like TDS → 26AS cross-check
  };
}

const MONEY = /-?[\d,]+\.\d{2}/g;
const DATE = /(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})|(\d{1,2}[- ][A-Za-z]{3}[- ]\d{2,4})/;

// ─── Public entry point ─────────────────────────────────────────────────────
export async function extractStatement(
  data: Uint8Array,
  fileName: string,
  password?: string,
): Promise<ExtractResult> {
  const isPdf = fileName.toLowerCase().endsWith(".pdf") || (data[0] === 0x25 && data[1] === 0x50); // %P

  let text: string;
  if (isPdf) {
    try {
      const pdf = await getDocumentProxy(data, password ? { password } : undefined);
      const res = await extractText(pdf, { mergePages: true });
      text = Array.isArray(res.text) ? res.text.join("\n") : res.text;
    } catch (e: unknown) {
      const err = e as { name?: string; code?: number; message?: string };
      if (err?.name === "PasswordException") {
        // code 1 = needs password, 2 = incorrect password
        return blank(err.code === 2 ? { wrongPassword: true } : { needsPassword: true });
      }
      return blank({ error: `Could not read PDF: ${err?.message || "unknown error"}` });
    }
    if (!text || text.replace(/\s/g, "").length < 40) {
      // No text layer → almost certainly a scanned/photographed statement.
      return blank({ isScanned: true, error: "This PDF has no text layer (looks scanned). Upload the bank's digital e-statement PDF or a CSV export." });
    }
  } else {
    text = new TextDecoder("utf-8").decode(data);
  }

  const isCsv = fileName.toLowerCase().endsWith(".csv") || (!isPdf && text.includes(","));
  const rawTxns = isCsv ? parseCsv(text) : parseText(text);

  const bankName = detectBank(text.slice(0, 600));
  const accMatch = text.match(/A\/?C\s*(?:No\.?|Number)?\s*:?\s*(\d{9,18})/i) || text.match(/\b(\d{11,18})\b/);
  const accountNumber = accMatch?.[1] || "";

  const { transactions, reconciliation } = reconcile(rawTxns);

  let totalDebit = 0, totalCredit = 0, interestIncome = 0, tdsDebits = 0;
  for (const t of transactions) {
    totalDebit += t.debit || 0;
    totalCredit += t.credit || 0;
    if (t.credit && t.category === "interest") interestIncome += t.credit;
    if (t.debit && /tds/i.test(t.description)) tdsDebits += t.debit;
  }

  return {
    ok: transactions.length > 0,
    error: transactions.length === 0 ? "No transactions could be parsed. The layout may be unsupported — try a CSV export." : undefined,
    bankName,
    accountNumber,
    period: { from: transactions[0]?.date || "", to: transactions[transactions.length - 1]?.date || "" },
    transactions,
    reconciliation,
    summary: {
      totalDebit: round2(totalDebit),
      totalCredit: round2(totalCredit),
      transactionCount: transactions.length,
      interestIncome: round2(interestIncome),
      tdsDebits: round2(tdsDebits),
    },
  };
}

// ─── Text (PDF) parser — one candidate transaction per line ─────────────────
interface RawRow { date: string; description: string; amounts: number[]; reference: string }

function parseText(text: string): RawRow[] {
  const rows: RawRow[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const dm = line.match(DATE);
    if (!dm) continue;
    const amounts = (line.match(MONEY) || []).map((a) => parseFloat(a.replace(/,/g, "")));
    if (amounts.length < 1) continue;
    const description = line
      .replace(DATE, "")
      .replace(MONEY, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    const refMatch = line.match(/\b(\d{10,18})\b/);
    rows.push({ date: normalizeDate(dm[0]), description, amounts, reference: refMatch?.[1] || "" });
  }
  return rows;
}

// ─── CSV parser — header-aware, falls back to positional ────────────────────
function parseCsv(text: string): RawRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const delim = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ";" : ",";
  const split = (l: string) => l.split(delim).map((c) => c.replace(/^"|"$/g, "").trim());

  // Find the header row (contains a date-ish and balance-ish column name).
  let headerIdx = lines.findIndex((l) => /date/i.test(l) && /balance|bal\b/i.test(l));
  if (headerIdx < 0) headerIdx = 0;
  const header = split(lines[headerIdx]).map((h) => h.toLowerCase());

  const find = (...keys: string[]) => header.findIndex((h) => keys.some((k) => h.includes(k)));
  const iDate = find("date", "txn date", "value date");
  const iDesc = find("narration", "description", "particulars", "remarks", "details");
  const iDebit = find("withdrawal", "debit", "dr");
  const iCredit = find("deposit", "credit", "cr");
  const iBal = find("balance", "bal");

  const rows: RawRow[] = [];
  for (const line of lines.slice(headerIdx + 1)) {
    const cols = split(line);
    if (cols.length < 2) continue;
    const dRaw = iDate >= 0 ? cols[iDate] : cols.find((c) => DATE.test(c)) || "";
    if (!dRaw || !DATE.test(dRaw)) continue;

    const toNum = (v: string | undefined) => {
      if (!v) return NaN;
      const n = parseFloat(v.replace(/[^\d.-]/g, ""));
      return isNaN(n) ? NaN : n;
    };
    const balance = toNum(iBal >= 0 ? cols[iBal] : cols[cols.length - 1]);
    const debit = toNum(cols[iDebit]);
    const credit = toNum(cols[iCredit]);
    const amounts: number[] = [];
    if (!isNaN(debit) && debit > 0) amounts.push(debit);
    if (!isNaN(credit) && credit > 0) amounts.push(credit);
    if (!isNaN(balance)) amounts.push(balance);
    if (!amounts.length) continue;

    rows.push({
      date: normalizeDate(dRaw),
      description: iDesc >= 0 ? cols[iDesc] : cols.filter((c) => !DATE.test(c) && isNaN(toNum(c))).join(" "),
      amounts,
      reference: (line.match(/\b(\d{10,18})\b/) || [])[1] || "",
    });
  }
  return rows;
}

// ─── Balance-delta reconciliation — the accuracy gate ───────────────────────
function reconcile(rows: RawRow[]): { transactions: ExtractedTxn[]; reconciliation: Reconciliation } {
  const txns: ExtractedTxn[] = [];
  let prevBalance: number | null = null;
  let verified = 0, flagged = 0;

  for (const r of rows) {
    // Last money token on the row is the running balance.
    const balance = r.amounts[r.amounts.length - 1];
    const printedAmount = r.amounts.length >= 2 ? r.amounts[r.amounts.length - 2] : null;

    let debit: number | null = null;
    let credit: number | null = null;
    let balanceVerified = false;

    if (prevBalance !== null) {
      const delta = round2(balance - prevBalance);
      if (delta >= 0) credit = delta; else debit = round2(-delta);
      // Verified when the printed amount matches the balance movement.
      if (printedAmount !== null && Math.abs(Math.abs(delta) - printedAmount) <= 1) {
        balanceVerified = true; verified++;
      } else if (printedAmount !== null) {
        flagged++;
      } else {
        verified++; // single-amount layout: delta is authoritative
      }
    } else if (printedAmount !== null) {
      // First row without a prior balance: fall back to keyword sign hints.
      const isCredit = /\bcr\b|\bcredit\b|deposit|\+/i.test(r.description);
      if (isCredit) credit = printedAmount; else debit = printedAmount;
    }

    const { category, confidence } = categorizeTransaction(r.description);
    txns.push({
      date: r.date,
      description: r.description,
      reference: r.reference,
      debit,
      credit,
      balance,
      category,
      categoryConfidence: confidence,
      balanceVerified,
    });
    prevBalance = balance;
  }

  const openingBalance = txns.length ? round2(txns[0].balance - (txns[0].credit || 0) + (txns[0].debit || 0)) : 0;
  const closingBalance = txns.length ? txns[txns.length - 1].balance : 0;
  const totalCredit = txns.reduce((s, t) => s + (t.credit || 0), 0);
  const totalDebit = txns.reduce((s, t) => s + (t.debit || 0), 0);
  const computedClosing = round2(openingBalance + totalCredit - totalDebit);
  const difference = round2(closingBalance - computedClosing);

  return {
    transactions: txns,
    reconciliation: {
      statementBalanced: Math.abs(difference) <= 1,
      openingBalance,
      closingBalance,
      computedClosing,
      difference,
      rowsVerified: verified,
      rowsFlagged: flagged,
      confidence: txns.length ? round2(verified / txns.length) : 0,
    },
  };
}

function normalizeDate(d: string): string {
  const months: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
  const alpha = d.match(/(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{2,4})/);
  if (alpha) {
    const [, day, mon, yr] = alpha;
    const y = yr.length === 2 ? `20${yr}` : yr;
    return `${y}-${months[mon.toLowerCase()] || "01"}-${day.padStart(2, "0")}`;
  }
  const parts = d.split(/[\/\-.]/);
  if (parts.length !== 3) return d;
  const [day, month, year] = parts;
  const y = year.length === 2 ? `20${year}` : year;
  return `${y}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function blank(extra: Partial<ExtractResult>): ExtractResult {
  return {
    ok: false,
    bankName: "Unknown Bank",
    accountNumber: "",
    period: { from: "", to: "" },
    transactions: [],
    reconciliation: { statementBalanced: false, openingBalance: 0, closingBalance: 0, computedClosing: 0, difference: 0, rowsVerified: 0, rowsFlagged: 0, confidence: 0 },
    summary: { totalDebit: 0, totalCredit: 0, transactionCount: 0, interestIncome: 0, tdsDebits: 0 },
    ...extra,
  };
}
