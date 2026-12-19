/**
 * Go2GST Document Processing Pipeline
 * Orchestrates preprocessing, OCR, classification, extraction, and validation.
 */

import type { IngestedDocument } from "./doc-ingest";
import { extractText, preprocessImage, cleanOCRText, detectLanguage } from "./doc-ocr";
import { classifyDocument, type ClassificationResult } from "./doc-classify";
import { validateGSTIN, crossCheckAmounts } from "./validate";
import { AIUnavailableError, completeForAccount, TEXT_MODEL } from "./ai-provider";
import { QuotaExceededError } from "./entitlements";

export interface ProcessedDocument {
  id: string;
  fileName: string;
  source: string;
  ocrText: string;
  ocrConfidence: number;
  language: string;
  classification: ClassificationResult;
  extraction: Record<string, unknown> | null;
  validations: { gstinValid: boolean | null; amountsMatch: boolean | null; warnings: string[] };
  processedAt: Date;
  processingTimeMs: number;
}

export type PipelineStage = "ingest" | "ocr" | "classify" | "extract" | "validate" | "index" | "save";

export interface PipelineProgress {
  documentId: string;
  stage: PipelineStage;
  progress: number; // 0-100
  message: string;
}

type ProgressCallback = (progress: PipelineProgress) => void;

// ─── Main Processing Pipeline ───

export async function processDocument(
  userId: string,
  doc: IngestedDocument,
  options: { skipAI?: boolean; languages?: string[]; onProgress?: ProgressCallback } = {}
): Promise<ProcessedDocument> {
  const startTime = Date.now();
  const { skipAI = false, languages = ["english", "hindi"], onProgress } = options;

  const emit = (stage: PipelineStage, progress: number, message: string) => {
    onProgress?.({ documentId: doc.id, stage, progress, message });
  };

  // Stage 1: Preprocess
  emit("ingest", 10, "Preprocessing document...");
  let buffer = doc.rawBuffer;
  if (doc.format === "image") {
    try { buffer = await preprocessImage(buffer); } catch { /* use original */ }
  }

  // Stage 2: OCR
  emit("ocr", 30, "Extracting text...");
  const ocrResult = await extractText({ ...doc, rawBuffer: buffer }, languages);
  const cleanText = cleanOCRText(ocrResult.text);
  const language = detectLanguage(cleanText);


  // Stage 3: Classify
  emit("classify", 50, "Classifying document...");
  const classification = classifyDocument(cleanText);


  // Stage 4: AI extraction through the account's approved text provider.
  emit("extract", 65, skipAI ? "Skipping AI extraction..." : "Extracting GST data with AI...");
  let extraction: Record<string, unknown> | null = null;

  if (!skipAI && cleanText.length > 20) {
    extraction = await callAIExtraction(userId, cleanText);
  }

  // Stage 5: Validate
  emit("validate", 80, "Validating data...");
  const validations = validateExtractedData(extraction);

  emit("save", 100, "Complete");

  return {
    id: doc.id,
    fileName: doc.fileName,
    source: doc.source,
    ocrText: cleanText,
    ocrConfidence: ocrResult.confidence,
    language,
    classification,
    extraction,
    validations,
    processedAt: new Date(),
    processingTimeMs: Date.now() - startTime,
  };
}

// ─── AI Extraction (text-based, not vision — much cheaper) ───

async function callAIExtraction(userId: string, text: string): Promise<Record<string, unknown> | null> {
  try {
    const result = await completeForAccount(userId, {
      model: TEXT_MODEL,
      messages: [
        { role: "system", content: EXTRACTION_PROMPT },
        { role: "user", content: text.slice(0, 6000) },
      ],
      temperature: 0.1,
      maxTokens: 3000,
      json: true,
    });
    return JSON.parse(result);
  } catch (error) {
    if (error instanceof AIUnavailableError || error instanceof QuotaExceededError || error instanceof SyntaxError) return null;
    throw error;
  }
}

function validateExtractedData(data: Record<string, unknown> | null) {
  const warnings: string[] = [];
  let gstinValid: boolean | null = null;
  let amountsMatch: boolean | null = null;

  if (!data) return { gstinValid, amountsMatch, warnings };

  const seller = data.seller as Record<string, unknown> | undefined;
  if (seller?.gstin) {
    const result = validateGSTIN(seller.gstin as string);
    gstinValid = result.valid;
    if (!result.valid) warnings.push("Seller GSTIN checksum failed");
  }

  const items = (data.line_items || []) as Array<Record<string, unknown>>;
  const totals = data.totals as Record<string, unknown> | undefined;
  if (items.length > 0 && totals?.grand_total) {
    const check = crossCheckAmounts(
      items.map((i) => ({ taxable_value: i.taxable_value as number, cgst_amount: i.cgst_amount as number, sgst_amount: i.sgst_amount as number, igst_amount: i.igst_amount as number, cess_amount: i.cess_amount as number })),
      totals.grand_total as number
    );
    amountsMatch = check.matches;
    if (!check.matches) warnings.push("Calculated total doesn't match printed total");
  }

  return { gstinValid, amountsMatch, warnings };
}

const EXTRACTION_PROMPT = `You are an Indian accounting AI. Extract GST data from the OCR text. Return ONLY valid JSON with: document_type, confidence, seller{name,gstin,state,state_code}, buyer{name,gstin,state_code}, invoice_number, invoice_date, financial_year, supply_type, line_items[{description,hsn_code,sac_code,quantity,unit_price,taxable_value,gst_rate_percent,cgst_amount,sgst_amount,igst_amount}], totals{subtotal,total_cgst,total_sgst,total_igst,grand_total}, itc{eligible,type,blocked_reason}, suggested_category, transaction_direction. If a field is not found, use null.`;
