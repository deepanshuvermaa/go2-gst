/**
 * Multi-stage extraction pipeline inspired by Google ADK invoice-processing agent.
 * Stage 1: Classify document type
 * Stage 2: Extract structured fields via LLM
 * Stage 3: Validate (GSTIN format, math checks, HSN lookup)
 * Stage 4: Decide (ITC eligibility, supply type, confidence)
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";

function getGroqKeys(): string[] {
  const keys = (process.env.GROQ_API_KEYS || process.env.GROQ_API_KEY || "").split(",").map(k => k.trim()).filter(Boolean);
  return keys;
}

let keyIndex = 0;

function getNextKey(): string {
  const keys = getGroqKeys();
  if (keys.length === 0) throw new Error("No GROQ API keys configured");
  const key = keys[keyIndex % keys.length];
  keyIndex++;
  return key;
}

async function callGroq(systemPrompt: string, userContent: string | object[], temperature = 0.1) {
  const messages: any[] = [{ role: "system", content: systemPrompt }];
  if (typeof userContent === "string") {
    messages.push({ role: "user", content: userContent });
  } else {
    messages.push({ role: "user", content: userContent });
  }

  const keys = getGroqKeys();
  let lastError: Error | null = null;

  // Try each key on rate limit (429)
  for (let attempt = 0; attempt < keys.length; attempt++) {
    const key = getNextKey();
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: MODEL, messages, temperature, response_format: { type: "json_object" } }),
    });

    if (res.ok) {
      const data = await res.json();
      return JSON.parse(data.choices[0].message.content);
    }

    if (res.status === 429) {
      lastError = new Error(`Rate limited on key ${attempt + 1}, rotating...`);
      continue; // try next key
    }

    throw new Error(`Groq API error: ${res.status}`);
  }

  throw lastError || new Error("All Groq API keys rate limited");
}

// ─── Stage 1: Classify ──────────────────────────────────────────────────────

const CLASSIFY_PROMPT = `You classify Indian business documents. Given the document text or image, output JSON:
{"document_type": "tax_invoice"|"bill_of_supply"|"credit_note"|"debit_note"|"receipt"|"upi_screenshot"|"bank_statement"|"salary_slip"|"proforma"|"delivery_challan"|"unknown", "language": "en"|"hi"|"ta"|"te"|"mr"|"gu"|"kn"|"bn"|"other", "confidence": 0.0-1.0}
Only output JSON.`;

export async function classifyDocument(content: string | object[]): Promise<{
  document_type: string;
  language: string;
  confidence: number;
}> {
  return callGroq(CLASSIFY_PROMPT, content);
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

export async function extractFields(content: string | object[]): Promise<any> {
  return callGroq(EXTRACT_PROMPT, content);
}

// ─── Stage 3: Validate ──────────────────────────────────────────────────────

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

interface ValidationResult {
  valid: boolean;
  warnings: string[];
  corrections: Record<string, any>;
}

export function validateExtraction(extracted: any, docType: string): ValidationResult {
  const warnings: string[] = [];
  const corrections: Record<string, any> = {};

  // GSTIN format validation
  if (extracted.seller?.gstin && !GSTIN_REGEX.test(extracted.seller.gstin)) {
    warnings.push(`Seller GSTIN "${extracted.seller.gstin}" has invalid format`);
  }
  if (extracted.buyer?.gstin && !GSTIN_REGEX.test(extracted.buyer.gstin)) {
    warnings.push(`Buyer GSTIN "${extracted.buyer.gstin}" has invalid format`);
  }

  // Supply type determination from state codes
  if (extracted.seller?.state_code && extracted.buyer?.state_code) {
    const isInterState = extracted.seller.state_code !== extracted.buyer.state_code;
    corrections.supply_type = isInterState ? "INTER_STATE" : "INTRA_STATE";

    // Tax consistency check
    if (isInterState && (extracted.totals?.total_cgst || extracted.totals?.total_sgst)) {
      warnings.push("Inter-state supply should have IGST, not CGST/SGST");
    }
    if (!isInterState && extracted.totals?.total_igst) {
      warnings.push("Intra-state supply should have CGST+SGST, not IGST");
    }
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

  if (totals.grand_total && totals.subtotal && totals.total_tax) {
    const expected = totals.subtotal + totals.total_tax + (totals.round_off || 0);
    if (Math.abs(expected - totals.grand_total) > 1) {
      warnings.push(`Grand total mismatch: expected ${expected} vs stated ${totals.grand_total}`);
    }
  }

  // Tax amount verification per line item
  for (const item of lineItems) {
    if (item.taxable_value && item.gst_rate_percent) {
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
  supply_type: string;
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
      (li: any) => li.hsn_code && li.hsn_code.startsWith("84")
    );
    itcType = hasCapitalGoods ? "capital_goods" : "inputs";
  }

  // Confidence scoring
  let confidence = 0.95;
  confidence -= warnings.length * 0.05;
  if (!extracted.seller?.gstin) confidence -= 0.1;
  if (!extracted.invoice_number) confidence -= 0.05;
  confidence = Math.max(0.1, Math.min(1.0, confidence));

  const supplyType = extracted.seller?.state_code && extracted.buyer?.state_code
    ? (extracted.seller.state_code !== extracted.buyer.state_code ? "INTER_STATE" : "INTRA_STATE")
    : "INTRA_STATE";

  return {
    itc_eligible: itcEligible,
    itc_type: itcEligible ? itcType : null,
    itc_blocked_reason: blockedReason,
    supply_type: supplyType,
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

export async function runExtractionPipeline(content: string | object[]): Promise<PipelineResult> {
  // Stage 1
  const classification = await classifyDocument(content);

  // Stage 2
  const extraction = await extractFields(content);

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
