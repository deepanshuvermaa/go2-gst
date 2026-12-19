/**
 * Multi-stage extraction pipeline inspired by Google ADK invoice-processing agent.
 * Stage 1: Classify document type
 * Stage 2: Extract structured fields via LLM
 * Stage 3: Validate (GSTIN format, math checks, HSN lookup)
 * Stage 4: Decide (ITC eligibility, supply type, confidence)
 */

import { AIUnavailableError, completeForAccount, TEXT_MODEL, VISION_MODEL, type aiProvider } from "./ai-provider";
import { stateCodeFromGstin, validateGSTIN } from "./validate";

type Complete = typeof aiProvider.complete;

async function callModel(complete: Complete, systemPrompt: string, content: string | object[]) {
  const result = await complete({
    model: typeof content === "string" ? TEXT_MODEL : VISION_MODEL,
    messages: [{ role: "system", content: systemPrompt }, { role: "user", content: typeof content === "string"
      ? content : [{ type: "text", text: "Read this document and respond in JSON." }, ...content] }],
    temperature: 0.1,
    maxTokens: 4500,
    json: true,
  });
  try {
    const data: unknown = JSON.parse(result);
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    // Fall through to local processing when the provider response is invalid.
  }
  throw new AIUnavailableError("AI provider returned an invalid document result");
}

// ─── Stage 1: Classify ──────────────────────────────────────────────────────

const CLASSIFY_PROMPT = `You classify Indian business documents. Given the document text or image, output JSON:
{"document_type": "tax_invoice"|"bill_of_supply"|"credit_note"|"debit_note"|"receipt"|"upi_screenshot"|"bank_statement"|"salary_slip"|"proforma"|"delivery_challan"|"unknown", "language": "en"|"hi"|"ta"|"te"|"mr"|"gu"|"kn"|"bn"|"other", "confidence": 0.0-1.0}
Only output JSON.`;

export class NotAnInvoiceError extends Error {}

async function classifyDocument(complete: Complete, content: string | object[]): Promise<{
  document_type: string;
  language: string;
  confidence: number;
}> {
  const { document_type, language, confidence } = await callModel(complete, CLASSIFY_PROMPT, content);
  if (typeof document_type !== "string" || typeof language !== "string" ||
    typeof confidence !== "number" || confidence < 0 || confidence > 1) {
    throw new AIUnavailableError("AI provider returned an invalid classification");
  }
  if (!["tax_invoice", "bill_of_supply", "credit_note", "debit_note"].includes(document_type)) {
    throw new NotAnInvoiceError("No invoice or credit/debit note recognised. Use Bank statements for bank files and Find missing credit for GSTR-2B.");
  }
  return { document_type, language, confidence };
}

// ─── Stage 2: Extract ───────────────────────────────────────────────────────

const EXTRACT_PROMPT = `You are an expert Indian accounting AI. Extract all fields from this Indian business document.

OUTPUT RULES:
1. Respond ONLY with valid JSON.
2. If a field is not present, output null.
3. Monetary amounts as numbers (no ₹ or commas).
4. Dates in ISO 8601: "YYYY-MM-DD".
5. GSTIN is exactly 15 characters.
6. HSN codes are 4/6/8 digits. SAC codes start with 99.
7. For intra-state: CGST + SGST. For inter-state: IGST only.

OUTPUT JSON:
{
  "seller": {"name":null,"gstin":null,"pan":null,"address":null,"city":null,"state":null,"state_code":null,"phone":null},
  "buyer": {"name":null,"gstin":null,"pan":null,"state":null,"state_code":null},
  "invoice_number":null, "invoice_date":null, "due_date":null, "financial_year":null,
  "place_of_supply":null, "place_of_supply_code":null,
  "irn":null, "ack_number":null, "ack_date":null, "ewb_number":null,
  "reverse_charge": false,
  "line_items": [{"sl_no":null,"description":null,"hsn_code":null,"sac_code":null,"product_type":"goods"|"services","quantity":null,"unit":null,"unit_price":null,"discount_percent":null,"discount_amount":null,"taxable_value":null,"gst_rate_percent":null,"cgst_rate":null,"cgst_amount":null,"sgst_rate":null,"sgst_amount":null,"igst_rate":null,"igst_amount":null,"cess_rate":null,"cess_amount":null,"line_total":null}],
  "totals": {"subtotal":null,"total_discount":null,"total_cgst":null,"total_sgst":null,"total_igst":null,"total_cess":null,"total_tax":null,"round_off":null,"grand_total":null},
  "payment": {"mode":null,"bank_name":null,"ifsc":null,"upi_id":null},
  "tds": {"applicable":false,"section":null,"amount":null},
  "tcs": {"applicable":false,"section":null,"amount":null},
  "suggested_category":null
}`;

async function extractFields(complete: Complete, content: string | object[]): Promise<any> {
  const fields = await callModel(complete, EXTRACT_PROMPT, content);
  const totals = fields.totals as Record<string, unknown> | null;
  if (!totals || !Number.isFinite(totals.grand_total) ||
      Object.values(totals).some((value) => value != null && !Number.isFinite(value)) ||
      [fields.seller, fields.buyer].some((party) => party != null && (typeof party !== "object" || Array.isArray(party))) ||
      (fields.suggested_category != null && typeof fields.suggested_category !== "string") ||
      (fields.line_items != null && (!Array.isArray(fields.line_items) ||
        fields.line_items.some((line) => !line || typeof line !== "object" || Array.isArray(line))))) {
    throw new AIUnavailableError("AI provider returned an incomplete invoice");
  }
  for (const party of [fields.seller, fields.buyer] as Array<Record<string, unknown> | null>) {
    if (party?.gstin != null) party.gstin = String(party.gstin).trim().toUpperCase() || null;
    if (party?.state_code != null) party.state_code = String(party.state_code).trim().padStart(2, "0");
  }
  if (fields.invoice_number != null) fields.invoice_number = String(fields.invoice_number).trim();
  if (fields.place_of_supply_code != null) fields.place_of_supply_code = String(fields.place_of_supply_code).trim().padStart(2, "0");
  if (Array.isArray(fields.line_items)) {
    for (const item of fields.line_items) {
      for (const key of ["hsn_code", "sac_code"]) if (item[key] != null) item[key] = String(item[key]).trim();
      for (const key of ["taxable_value", "gst_rate_percent", "cgst_amount", "sgst_amount", "igst_amount", "cess_amount", "line_total"]) {
        if (item[key] != null && !Number.isFinite(item[key])) throw new AIUnavailableError("Invalid item amount");
      }
    }
  }
  return fields;
}

// ─── Stage 3: Validate ──────────────────────────────────────────────────────

function supplyTypeOf(extracted: any) {
  const seller = extracted.seller?.state_code || stateCodeFromGstin(extracted.seller?.gstin);
  const pos = extracted.place_of_supply_code || extracted.buyer?.state_code || stateCodeFromGstin(extracted.buyer?.gstin);
  const inter = seller && pos ? String(seller).padStart(2, "0") !== String(pos).padStart(2, "0") : !!extracted.totals?.total_igst;
  return inter ? "INTER_STATE" : "INTRA_STATE";
}

interface ValidationResult {
  valid: boolean;
  warnings: string[];
  corrections: Record<string, any>;
}

export function validateExtraction(extracted: any, docType: string): ValidationResult {
  const warnings: string[] = [];
  const corrections: Record<string, any> = {};

  // GSTIN format validation
  if (extracted.seller?.gstin && !validateGSTIN(extracted.seller.gstin).valid) {
    warnings.push("Check the seller GSTIN");
  }
  if (extracted.buyer?.gstin && !validateGSTIN(extracted.buyer.gstin).valid) {
    warnings.push("Check the buyer GSTIN");
  }

  // Supply type determination from state codes
  corrections.supply_type = supplyTypeOf(extracted);
  if (corrections.supply_type === "INTER_STATE" && (extracted.totals?.total_cgst || extracted.totals?.total_sgst)) {
    warnings.push("Inter-state supply should have IGST, not CGST/SGST");
  }
  if (corrections.supply_type === "INTRA_STATE" && extracted.totals?.total_igst) {
    warnings.push("Intra-state supply should have CGST+SGST, not IGST");
  }

  // Math verification
  const totals = extracted.totals || {};
  const lineItems = extracted.line_items || [];

  if (lineItems.length > 0 && totals.subtotal) {
    const computedSubtotal = lineItems.reduce((s: number, li: any) => s + (li.taxable_value || 0), 0);
    if (Math.abs(computedSubtotal - totals.subtotal) > 1) {
      warnings.push(`Subtotal mismatch: computed ${computedSubtotal} vs stated ${totals.subtotal}`);
    }
  }

  if (totals.grand_total != null && totals.subtotal != null && totals.total_tax != null) {
    const expected = totals.subtotal + totals.total_tax + (totals.round_off || 0);
    if (Math.abs(expected - totals.grand_total) > 1) {
      warnings.push(`Grand total mismatch: expected ${expected} vs stated ${totals.grand_total}`);
    }
  }

  // Tax amount verification per line item
  for (const item of lineItems) {
    if (item.taxable_value != null && item.gst_rate_percent != null) {
      const expectedTax = item.taxable_value * item.gst_rate_percent / 100;
      const actualTax = (item.cgst_amount || 0) + (item.sgst_amount || 0) + (item.igst_amount || 0);
      if (Math.abs(expectedTax - actualTax) > 1) {
        warnings.push(`Line "${item.description}": tax mismatch (expected ${expectedTax.toFixed(2)}, got ${actualTax.toFixed(2)})`);
      }
    }
  }

  return { valid: warnings.length === 0, warnings, corrections };
}

// ─── Stage 4: Decide ────────────────────────────────────────────────────────

export interface PipelineDecision {
  itc_eligible: boolean;
  itc_type: string | null;
  itc_blocked_reason: string | null;
  supply_type: "INTER_STATE" | "INTRA_STATE";
  confidence: number;
  amounts_match: boolean;
}

const BLOCKED_ITC_CATEGORIES = ["food & beverage", "personal", "gifts", "club membership", "health & fitness"];

export function decideITC(extracted: any, docType: string, warnings: string[]): PipelineDecision {
  let itcEligible = true;
  let itcType: string | null = "inputs";
  let blockedReason: string | null = null;

  // No ITC on bill of supply (unregistered seller)
  if (docType === "bill_of_supply" || docType === "receipt") {
    itcEligible = false;
    blockedReason = "Bill of supply / receipt from unregistered dealer";
  }

  // No ITC without seller GSTIN
  if (!extracted.seller?.gstin) {
    itcEligible = false;
    blockedReason = "Seller GSTIN missing - unregistered dealer";
  } else if (!validateGSTIN(extracted.seller.gstin).valid) {
    itcEligible = false;
    blockedReason = "Check the seller GSTIN before claiming credit";
  }

  // Blocked categories under Section 17(5)
  const category = (extracted.suggested_category || "").toLowerCase();
  if (BLOCKED_ITC_CATEGORIES.some((c) => category.includes(c))) {
    itcEligible = false;
    blockedReason = `Blocked under Section 17(5): ${category}`;
  }

  // Determine ITC type
  if (itcEligible) {
    const hasCapitalGoods = (extracted.line_items || []).some(
      (li: any) => String(li.hsn_code ?? "").startsWith("84")
    );
    itcType = hasCapitalGoods ? "capital_goods" : "inputs";
  }

  // Confidence scoring
  let confidence = 0.95;
  confidence -= warnings.length * 0.05;
  if (!extracted.seller?.gstin) confidence -= 0.1;
  if (!extracted.invoice_number) confidence -= 0.05;
  confidence = Math.max(0.1, Math.min(1.0, confidence));

  return {
    itc_eligible: itcEligible,
    itc_type: itcEligible ? itcType : null,
    itc_blocked_reason: blockedReason,
    supply_type: supplyTypeOf(extracted),
    confidence,
    amounts_match: warnings.filter((w) => w.includes("mismatch")).length === 0,
  };
}

// ─── Full Pipeline ──────────────────────────────────────────────────────────

export interface PipelineResult {
  classification: { document_type: string; language: string; confidence: number };
  extraction: any;
  validation: ValidationResult;
  decision: PipelineDecision;
}

export async function runExtractionPipeline(userId: string, content: string | object[]): Promise<PipelineResult> {
  return extractInvoice(content, (request) => completeForAccount(userId, request));
}

export async function extractInvoice(content: string | object[], complete: Complete): Promise<PipelineResult> {
  // Stage 1
  const classification = await classifyDocument(complete, content);

  // Stage 2
  const extraction = await extractFields(complete, content);

  // Stage 3
  const validation = validateExtraction(extraction, classification.document_type);

  // Apply corrections from validation
  if (validation.corrections.supply_type) {
    extraction.supply_type = validation.corrections.supply_type;
  }

  // Stage 4
  const decision = decideITC(extraction, classification.document_type, validation.warnings);

  return { classification, extraction, validation, decision };
}
