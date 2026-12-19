import { readDocumentPdf, UploadError } from "./uploads";

export async function extractText(bytes: Buffer, format: "image" | "pdf") {
  if (format === "pdf") {
    return { text: await readDocumentPdf(bytes), confidence: 0.95 };
  }

  const buffer = await preprocessImage(bytes).catch(() => bytes);
  const Tesseract = await import("tesseract.js");
  const workerReady = Tesseract.createWorker("eng+hin");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new UploadError("OCR timed out. Try a smaller image.", 408)), 30_000);
  });
  const { data } = await Promise.race([workerReady.then((worker) => worker.recognize(buffer)), timeout])
    .finally(() => {
      clearTimeout(timer);
      void workerReady.then((worker) => worker.terminate()).catch(() => {});
    });

  return { text: data.text, confidence: data.confidence / 100 };
}

// ─── Image Preprocessing for Better OCR ───

async function preprocessImage(buffer: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;

  return await sharp(buffer)
    .timeout({ seconds: 8 })
    .grayscale()
    .normalize()
    .sharpen()
    .resize({ width: 2000, withoutEnlargement: true })
    .toBuffer();
}

// ─── Text Cleanup ───

export function cleanOCRText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+/g, " ")
    .replace(/^\s+$/gm, "")
    .trim();
}
