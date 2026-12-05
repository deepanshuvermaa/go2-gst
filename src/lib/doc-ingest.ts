/**
 * Go2GST Document Ingestion Engine
 * Handles: file upload, email forwarding, folder watching, multi-format processing
 */

import { EventEmitter } from "events";
import { randomUUID } from "node:crypto";
import { pdfPageCount } from "./pdf-text";
import { UploadError } from "./uploads";

export type DocFormat = "pdf" | "image" | "excel" | "word" | "text" | "unknown";
export type IngestionSource = "upload" | "email" | "folder" | "telegram" | "api";

export interface IngestedDocument {
  id: string;
  fileName: string;
  format: DocFormat;
  source: IngestionSource;
  sourceEmail?: string;
  rawBuffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  ingestedAt: Date;
  metadata: Record<string, string>;
}

export const ingestionEvents = new EventEmitter();

// ─── Format Detection ───

const FORMAT_MAP: Record<string, DocFormat> = {
  "application/pdf": "pdf",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/tiff": "image",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "excel",
  "application/vnd.ms-excel": "excel",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word",
  "application/msword": "word",
  "text/plain": "text",
  "text/csv": "text",
};

export function detectFormat(mimeType: string, fileName: string): DocFormat {
  if (FORMAT_MAP[mimeType]) return FORMAT_MAP[mimeType];
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "pdf";
  if (["jpg", "jpeg", "png", "webp", "tiff", "bmp"].includes(ext || "")) return "image";
  if (["xlsx", "xls", "csv"].includes(ext || "")) return "excel";
  if (["doc", "docx"].includes(ext || "")) return "word";
  if (["txt"].includes(ext || "")) return "text";
  return "unknown";
}

// ─── Ingest from Upload ───

export async function ingestFromUpload(buffer: Buffer, fileName: string, mimeType: string): Promise<IngestedDocument> {
  const format = detectFormat(mimeType, fileName);
  const pageCount = format === "pdf"
    ? await pdfPageCount(buffer).catch(() => { throw new UploadError("Invalid or encrypted PDF", 422); })
    : 1;

  const doc: IngestedDocument = {
    id: generateDocId(),
    fileName,
    format,
    source: "upload",
    rawBuffer: buffer,
    mimeType,
    sizeBytes: buffer.length,
    pageCount,
    ingestedAt: new Date(),
    metadata: {},
  };

  ingestionEvents.emit("document:ingested", doc);
  return doc;
}

// ─── Multi-Page PDF Splitting ───

export async function splitMultiPagePDF(buffer: Buffer): Promise<Buffer[]> {
  const { pdfPageCount } = await import("./pdf-text");
  const numpages = await pdfPageCount(buffer);

  // If single page or small doc, return as-is
  if (numpages <= 1) return [buffer];

  // For multi-page, we return the whole buffer
  // In production, use pdf-lib to split by page
  return [buffer];
}

// ─── Helpers ───

async function estimatePageCount(buffer: Buffer, format: DocFormat): Promise<number> {
  if (format === "pdf") {
    try {
      const { pdfPageCount } = await import("./pdf-text");
      return await pdfPageCount(buffer);
    } catch { return 1; }
  }
  return 1;
}

function generateDocId(): string {
  return randomUUID();
}
