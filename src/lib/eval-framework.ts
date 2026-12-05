/**
 * Eval framework: compare extraction output against ground truth.
 * Inspired by Google ADK's two-layer eval (deterministic + optional LLM judge).
 */

import { db } from "./db";

interface FieldResult {
  field: string;
  expected: any;
  got: any;
  match: boolean;
  group: string;
}

interface EvalCaseResult {
  transactionId: string;
  score: number;
  fieldResults: FieldResult[];
  decisionMatch: boolean;
}

const NUMERIC_TOLERANCE = 1; // ±₹1

const FIELD_GROUPS: Record<string, string[]> = {
  header: ["invoice_number", "invoice_date", "financial_year", "document_type"],
  seller: ["seller_name", "seller_gstin", "seller_state", "seller_state_code"],
  buyer: ["buyer_name", "buyer_gstin", "buyer_state"],
  totals: ["subtotal", "total_cgst", "total_sgst", "total_igst", "total_tax", "grand_total"],
  decision: ["itc_eligible", "supply_type"],
};

function flattenExtraction(tx: any): Record<string, any> {
  return {
    invoice_number: tx.invoiceNumber,
    invoice_date: tx.invoiceDate ? new Date(tx.invoiceDate).toISOString().split("T")[0] : null,
    financial_year: tx.financialYear,
    document_type: tx.documentType,
    seller_name: tx.sellerName,
    seller_gstin: tx.sellerGstin,
    seller_state: tx.sellerState,
    seller_state_code: tx.sellerStateCode,
    buyer_name: tx.buyerName,
    buyer_gstin: tx.buyerGstin,
    buyer_state: tx.buyerState,
    subtotal: tx.subtotal ? Number(tx.subtotal) : null,
    total_cgst: tx.totalCgst ? Number(tx.totalCgst) : null,
    total_sgst: tx.totalSgst ? Number(tx.totalSgst) : null,
    total_igst: tx.totalIgst ? Number(tx.totalIgst) : null,
    total_tax: tx.totalTax ? Number(tx.totalTax) : null,
    grand_total: tx.grandTotal ? Number(tx.grandTotal) : null,
    itc_eligible: tx.itcEligible,
    supply_type: tx.supplyType,
  };
}

function compareField(expected: any, got: any): boolean {
  if (expected === null || expected === undefined) return got === null || got === undefined;
  if (typeof expected === "number" && typeof got === "number") {
    return Math.abs(expected - got) <= NUMERIC_TOLERANCE;
  }
  if (typeof expected === "string" && typeof got === "string") {
    return expected.toLowerCase().trim() === got.toLowerCase().trim();
  }
  return expected === got;
}

export function evaluateCase(extracted: Record<string, any>, groundTruth: Record<string, any>): EvalCaseResult {
  const fieldResults: FieldResult[] = [];

  for (const [group, fields] of Object.entries(FIELD_GROUPS)) {
    for (const field of fields) {
      if (!(field in groundTruth)) continue;
      const match = compareField(groundTruth[field], extracted[field]);
      fieldResults.push({ field, expected: groundTruth[field], got: extracted[field], match, group });
    }
  }

  const total = fieldResults.length;
  const matched = fieldResults.filter((f) => f.match).length;
  const score = total > 0 ? matched / total : 1;

  const decisionMatch = fieldResults
    .filter((f) => f.group === "decision")
    .every((f) => f.match);

  return { transactionId: "", score, fieldResults, decisionMatch };
}

/** Run eval across all ground truth cases for an org */
export async function runEval(orgId: string, userId: string): Promise<{
  totalCases: number;
  avgScore: number;
  fieldScores: Record<string, number>;
  results: EvalCaseResult[];
}> {
  const groundTruths = await db.groundTruth.findMany({ where: { orgId } });

  if (groundTruths.length === 0) {
    return { totalCases: 0, avgScore: 1, fieldScores: {}, results: [] };
  }

  const txIds = groundTruths.map((gt) => gt.transactionId);
  const transactions = await db.transaction.findMany({ where: { id: { in: txIds }, userId } });
  const txMap = new Map(transactions.map((tx) => [tx.id, tx]));

  const results: EvalCaseResult[] = [];

  for (const gt of groundTruths) {
    const tx = txMap.get(gt.transactionId);
    if (!tx) continue;

    const extracted = flattenExtraction(tx);
    const truth = gt.correctedData as Record<string, any>;
    const result = evaluateCase(extracted, truth);
    result.transactionId = gt.transactionId;
    results.push(result);
  }

  if (!results.length) return { totalCases: 0, avgScore: 1, fieldScores: {}, results: [] };
  const avgScore = results.reduce((s, r) => s + r.score, 0) / results.length;

  // Per-field accuracy
  const fieldCounts: Record<string, { total: number; matched: number }> = {};
  for (const r of results) {
    for (const fr of r.fieldResults) {
      if (!fieldCounts[fr.field]) fieldCounts[fr.field] = { total: 0, matched: 0 };
      fieldCounts[fr.field].total++;
      if (fr.match) fieldCounts[fr.field].matched++;
    }
  }
  const fieldScores: Record<string, number> = {};
  for (const [field, counts] of Object.entries(fieldCounts)) {
    fieldScores[field] = counts.matched / counts.total;
  }

  // Persist eval run
  await db.evalRun.create({
    data: { orgId, totalCases: results.length, avgScore, fieldScores },
  });

  return { totalCases: results.length, avgScore, fieldScores, results };
}

/** Save a ground truth correction */
export async function saveGroundTruth(transactionId: string, orgId: string, correctedBy: string, correctedData: Record<string, any>, notes?: string) {
  const owned = await db.transaction.findFirst({ where: { id: transactionId, userId: correctedBy }, select: { id: true } });
  if (!owned) return null;
  return db.groundTruth.upsert({
    where: { transactionId },
    create: { transactionId, orgId, correctedBy, correctedData, notes },
    update: { orgId, correctedData, correctedBy, notes },
  });
}
