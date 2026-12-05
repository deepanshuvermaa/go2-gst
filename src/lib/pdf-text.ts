/**
 * Shared PDF helpers built on unpdf (serverless PDF.js, zero native deps).
 * Replaces the former `pdf-parse` dependency across the codebase.
 */

import { extractText, getResolvedPDFJS } from "unpdf";
import type { getDocumentProxy } from "unpdf";

export class PdfPageLimitError extends Error {}

async function readPdf<T>(
  bytes: Uint8Array,
  password: string | undefined,
  read: (pdf: Awaited<ReturnType<typeof getDocumentProxy>>) => Promise<T>,
) {
  const pdfjs = await getResolvedPDFJS();
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), password, stopAtErrors: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("PDF processing timed out")), 15_000);
    });
    return await Promise.race([task.promise.then(read), timeout]);
  } finally {
    clearTimeout(timer);
    void task.destroy().catch(() => {});
  }
}

/** Extract the full text layer of a PDF. Returns "" for scanned/image PDFs. */
export async function pdfExtractText(buffer: Uint8Array, password?: string, maxPages = 40) {
  return readPdf(buffer, password, async (pdf) => {
    if (pdf.numPages > maxPages) throw new PdfPageLimitError();
    const result = await extractText(pdf, { mergePages: true });
    return { text: result.text, pages: pdf.numPages };
  });
}

/** Page count only. */
export async function pdfPageCount(buffer: Buffer | Uint8Array): Promise<number> {
  return readPdf(buffer, undefined, async (pdf) => pdf.numPages);
}
