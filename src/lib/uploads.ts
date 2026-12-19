import { NextResponse } from "next/server";
import sharp from "sharp";
import { PdfPageLimitError, pdfExtractText } from "./pdf-text";

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const MAX_PDF_PAGES = 40;
const BODY_TIMEOUT_MS = 15_000;

export class UploadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function uploadErrorResponse(error: unknown) {
  if (!(error instanceof UploadError)) throw error;
  return NextResponse.json({ error: error.message }, { status: error.status });
}

export async function readLimitedBody(request: Request | Response, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new UploadError("Upload is too large", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new UploadError("Request body is required", 400);

  const chunks: Uint8Array[] = [];
  let size = 0;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BODY_TIMEOUT_MS);
  const onTimeout = () => { void reader.cancel().catch(() => {}); };
  controller.signal.addEventListener("abort", onTimeout, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (controller.signal.aborted) throw new UploadError("Upload timed out", 408);
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new UploadError("Upload is too large", 413);
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    clearTimeout(timeout);
    void reader.cancel().catch(() => {});
  }
}

export async function readDocumentForm(request: Request) {
  const contentType = request.headers.get("content-type");
  if (!contentType?.startsWith("multipart/form-data;")) throw new UploadError("Expected a document upload", 415);
  const body = await readLimitedBody(request, MAX_DOCUMENT_BYTES + 64 * 1024);
  const form = await new Response(new Uint8Array(body), { headers: { "Content-Type": contentType } }).formData()
    .catch(() => { throw new UploadError("Invalid multipart upload", 400); });
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new UploadError("A non-empty file is required", 400);
  if (file.size > MAX_DOCUMENT_BYTES) throw new UploadError("Upload is too large", 413);
  return { form, file, bytes: Buffer.from(await file.arrayBuffer()) };
}

export function isPdf(bytes: Buffer) {
  return bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
}

export async function imageMimeType(bytes: Buffer) {
  const image = await sharp(bytes, { limitInputPixels: 20_000_000 }).metadata().catch(() => null);
  if (!image?.width || !image.height || image.width * image.height > 20_000_000 || (image.pages ?? 1) > 1) {
    throw new UploadError("Invalid or oversized image", 415);
  }
  if (image.format === "jpeg" || image.format === "png" || image.format === "webp") return `image/${image.format}`;
  throw new UploadError("Use a JPEG, PNG, or WebP image", 415);
}

export async function readDocumentPdf(bytes: Buffer) {
  const { text } = await pdfExtractText(bytes, undefined, MAX_PDF_PAGES).catch((error: unknown) => {
    if (error instanceof PdfPageLimitError) throw new UploadError("PDF has too many pages", 413);
    throw new UploadError("Invalid or encrypted PDF", 422);
  });
  if (!text.trim()) throw new UploadError("Use a digital PDF or upload the scanned page as an image", 422);
  return text;
}

export async function readInvoiceContent(bytes: Buffer) {
  if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES) throw new UploadError("Invalid document size", 413);
  if (isPdf(bytes)) {
    const text = await readDocumentPdf(bytes);
    return { mimeType: "application/pdf", content: text.slice(0, 30_000) };
  }
  const mimeType = await imageMimeType(bytes);
  return { mimeType, content: [{ type: "image_url", image_url: { url: `data:${mimeType};base64,${bytes.toString("base64")}` } }] };
}
