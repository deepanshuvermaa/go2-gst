/**
 * Shared PDF helpers built on unpdf (serverless PDF.js, zero native deps).
 * Replaces the former `pdf-parse` dependency across the codebase.
 */

import { extractText, getDocumentProxy } from "unpdf";

function toUint8(buffer: Buffer | Uint8Array): Uint8Array {
  return buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
}

/** Extract the full text layer of a PDF. Returns "" for scanned/image PDFs. */
export async function pdfExtractText(buffer: Buffer | Uint8Array, password?: string): Promise<{ text: string; pages: number }> {
  const pdf = await getDocumentProxy(toUint8(buffer), password ? { password } : undefined);
  const res = await extractText(pdf, { mergePages: true });
  const text = Array.isArray(res.text) ? res.text.join("\n") : res.text;
  return { text: text || "", pages: pdf.numPages };
}

/** Page count only. */
export async function pdfPageCount(buffer: Buffer | Uint8Array): Promise<number> {
  const pdf = await getDocumentProxy(toUint8(buffer));
  return pdf.numPages;
}
