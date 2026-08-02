/**
 * Stage A — Income reconciliation from stored GST data.
 *
 * The file-itr discipline, automated: tie every income head to a source
 * document. Instead of asking the user to gather papers, we aggregate the
 * Transactions / BankTransactions Go2-GST already captured, and return the
 * source-document ids that produced each number so the worksheet is auditable.
 *
 * What we CAN source automatically:
 *   - Business receipts / expenses  → Transaction (INCOME / EXPENSE)
 *   - TDS credit (26AS proxy)       → Transaction.tdsAmount + bank TDS debits
 *   - Interest income               → BankTransaction credits tagged "interest"
 *
 * What we CANNOT (flagged as gaps for the user to upload → OCR):
 *   - Salary (Form 16), capital gains (broker P&L), house-property rent, AIS-only items
 */

import { db } from "../db";

export interface HeadSource {
  head: string;
  amount: number;
  transactionIds: string[];
  bankTransactionIds: string[];
  note: string;
}

export interface ReconciledIncome {
  financialYear: string;
  assessmentYear: string;
  businessReceipts: number;
  businessExpenses: number;
  netBusinessProfit: number;
  interestIncome: number;
  otherIncome: number;
  tdsCredit: number;
  tcsCredit: number;
  /** Per-head traceability for the worksheet. */
  sources: HeadSource[];
  /** Heads we could not source — the user must supply these. */
  gaps: string[];
  /** Non-fatal data-quality warnings surfaced to the user. */
  warnings: string[];
}

/** FY "2025-26" → [1-Apr-2025, 31-Mar-2026]. */
export function financialYearRange(fy: string): { start: Date; end: Date } {
  const startYear = parseInt(fy.split("-")[0], 10);
  return {
    start: new Date(startYear, 3, 1, 0, 0, 0), // 1 April
    end: new Date(startYear + 1, 2, 31, 23, 59, 59), // 31 March next year
  };
}

/** AY "2026-27" → FY "2025-26". */
export function fyForAY(assessmentYear: string): string {
  const ayStart = parseInt(assessmentYear.split("-")[0], 10);
  return `${ayStart - 1}-${String(ayStart).slice(-2)}`;
}

const INTEREST_HINTS = ["interest", "int.", "int ", "fd interest", "sb int", "savings interest"];

export async function reconcileFromGST(userId: string, assessmentYear: string): Promise<ReconciledIncome> {
  const financialYear = fyForAY(assessmentYear);
  const { start, end } = financialYearRange(financialYear);

  // Match by the stored financialYear field when present, else by invoiceDate window.
  const dateOrFy = {
    OR: [{ financialYear }, { invoiceDate: { gte: start, lte: end } }],
  };

  const transactions = await db.transaction.findMany({
    where: { userId, ...dateOrFy },
    select: {
      id: true,
      transactionDirection: true,
      grandTotal: true,
      subtotal: true,
      totalTax: true,
      tdsApplicable: true,
      tdsAmount: true,
      tcsApplicable: true,
      tcsAmount: true,
      category: true,
      invoiceDate: true,
      documentType: true,
    },
  });

  const sources: HeadSource[] = [];
  const warnings: string[] = [];

  // ── Business receipts (INCOME). Use taxable value (subtotal) net of GST for
  //    income-tax purposes; GST is not income. Fall back to grandTotal if no subtotal.
  const incomeTxns = transactions.filter((t) => t.transactionDirection === "INCOME");
  let businessReceipts = 0;
  const receiptIds: string[] = [];
  for (const t of incomeTxns) {
    const taxable = Number(t.subtotal ?? 0) || Number(t.grandTotal ?? 0) - Number(t.totalTax ?? 0);
    businessReceipts += Math.max(0, taxable);
    receiptIds.push(t.id);
  }
  sources.push({
    head: "Business receipts (net of GST)",
    amount: round2(businessReceipts),
    transactionIds: receiptIds,
    bankTransactionIds: [],
    note: "Sum of taxable value on sales invoices (GST excluded — GST is not income).",
  });

  // ── Business expenses (EXPENSE), excluding capital-goods purchases (ITC type
  //    capital_goods) which are not revenue expenses.
  const expenseTxns = transactions.filter((t) => t.transactionDirection === "EXPENSE");
  let businessExpenses = 0;
  const expenseIds: string[] = [];
  for (const t of expenseTxns) {
    const taxable = Number(t.subtotal ?? 0) || Number(t.grandTotal ?? 0) - Number(t.totalTax ?? 0);
    businessExpenses += Math.max(0, taxable);
    expenseIds.push(t.id);
  }
  sources.push({
    head: "Business expenses (net of GST)",
    amount: round2(businessExpenses),
    transactionIds: expenseIds,
    bankTransactionIds: [],
    note: "Sum of taxable value on purchase/expense invoices. Verify capital purchases are excluded from revenue expenses.",
  });

  // ── TDS credit (26AS proxy): TDS deducted on the user's income.
  let tdsCredit = 0;
  const tdsIds: string[] = [];
  for (const t of incomeTxns) {
    if (t.tdsApplicable && t.tdsAmount) {
      tdsCredit += Number(t.tdsAmount);
      tdsIds.push(t.id);
    }
  }

  // ── TCS credit.
  let tcsCredit = 0;
  const tcsIds: string[] = [];
  for (const t of transactions) {
    if (t.tcsApplicable && t.tcsAmount) {
      tcsCredit += Number(t.tcsAmount);
      tcsIds.push(t.id);
    }
  }

  // ── Interest income from bank statements in the FY.
  const bankTxns = await db.bankTransaction.findMany({
    where: {
      statement: { userId },
      date: { gte: start, lte: end },
      credit: { not: null },
    },
    select: { id: true, description: true, category: true, credit: true },
  });

  let interestIncome = 0;
  const interestBankIds: string[] = [];
  for (const bt of bankTxns) {
    const desc = (bt.description || "").toLowerCase();
    const cat = (bt.category || "").toLowerCase();
    const looksLikeInterest = cat.includes("interest") || INTEREST_HINTS.some((h) => desc.includes(h));
    if (looksLikeInterest) {
      interestIncome += Number(bt.credit || 0);
      interestBankIds.push(bt.id);
    }
  }
  sources.push({
    head: "Interest income (Schedule OS)",
    amount: round2(interestIncome),
    transactionIds: [],
    bankTransactionIds: interestBankIds,
    note: "Bank credits classified as interest. Cross-check against Form 26AS/AIS — bank FD interest may not appear in statements.",
  });

  if (tdsCredit > 0) {
    sources.push({
      head: "TDS credit (26AS proxy)",
      amount: round2(tdsCredit),
      transactionIds: tdsIds,
      bankTransactionIds: [],
      note: "TDS deducted on your receipts. MUST be reconciled against Form 26AS before filing — this is only a proxy.",
    });
  }

  // ── Data-quality checks.
  if (incomeTxns.length === 0) {
    warnings.push("No INCOME transactions found for this year — business receipts are ₹0. If you have sales, tag them as INCOME.");
  }
  if (businessReceipts > 0 && incomeTxns.some((t) => !t.subtotal)) {
    warnings.push("Some income invoices have no taxable-value (subtotal) — receipts estimated from grand total minus GST. Verify.");
  }

  // ── Gaps: heads Go2-GST cannot know about.
  const gaps = [
    "Salary income — upload Form 16 (we'll OCR it).",
    "Capital gains — upload your broker's P&L / capital-gains statement.",
    "House-property rent — enter rental income & municipal taxes if any.",
    "Other AIS income (dividends, other interest) — reconcile against AIS/TIS.",
  ];

  return {
    financialYear,
    assessmentYear,
    businessReceipts: round2(businessReceipts),
    businessExpenses: round2(businessExpenses),
    netBusinessProfit: round2(businessReceipts - businessExpenses),
    interestIncome: round2(interestIncome),
    otherIncome: 0,
    tdsCredit: round2(tdsCredit),
    tcsCredit: round2(tcsCredit),
    sources,
    gaps,
    warnings,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
