import { db } from "./db";
import { ingestFromUpload } from "./doc-ingest";
import { processDocument } from "./doc-pipeline";
import { imageMimeType, isPdf, MAX_PDF_PAGES, UploadError } from "./uploads";
import { assertCanCapture, consumeUsage } from "./entitlements";
import { isAIProcessingEnabled } from "./ai-provider";

export async function previewDocument(userId: string, bytes: Buffer, file: Pick<File, "name">, { skipAI = false } = {}) {
  await assertCanCapture(userId);
  const mimeType = isPdf(bytes) ? "application/pdf" : await imageMimeType(bytes);
  const document = await ingestFromUpload(bytes, file.name, mimeType);
  if (document.pageCount > MAX_PDF_PAGES) throw new UploadError("PDF has too many pages", 413);
  const result = await processDocument(userId, document, { skipAI });
  if (!skipAI && isAIProcessingEnabled() && !result.extraction) {
    throw new UploadError("We could not read this document. Nothing was saved and this scan was not counted.", 503);
  }

  const seller = result.extraction?.seller as Record<string, unknown> | undefined;
  const totals = result.extraction?.totals as Record<string, unknown> | undefined;
  const amount = Number(totals?.grand_total);
  const date = result.extraction?.invoice_date;
  const category = result.extraction?.suggested_category;
  await db.$transaction(async (tx) => {
    await consumeUsage(userId, "CAPTURE", tx);
    await tx.processedDocument.create({
      data: {
        id: result.id,
        userId,
        title: file.name.slice(0, 255),
        text: result.ocrText.replaceAll("\0", "").slice(0, 100_000),
        vendor: (typeof seller?.name === "string" ? seller.name : result.classification.vendor?.name ?? "").slice(0, 255),
        gstin: (typeof seller?.gstin === "string" ? seller.gstin : result.classification.vendor?.gstin ?? "").slice(0, 15),
        category: (typeof category === "string" ? category : result.classification.category).slice(0, 100),
        documentType: result.classification.documentType,
        amount: Number.isFinite(amount) && Math.abs(amount) < 1e12 ? amount : 0,
        date: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : result.processedAt.toISOString().slice(0, 10),
      },
    });
  });

  return {
    success: true,
    documentId: result.id,
    ocrConfidence: result.ocrConfidence,
    classification: result.classification,
    extraction: result.extraction,
    validations: result.validations,
    processingTimeMs: result.processingTimeMs,
  };
}
