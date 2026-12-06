import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { captureInvoice } from "@/lib/capture-invoice";
import { AIUnavailableError, isAIProcessingEnabled } from "@/lib/ai-provider";
import { previewDocument } from "@/lib/document-preview";
import { QuotaExceededError } from "@/lib/entitlements";
import { reportOperationalError } from "@/lib/operational-errors";
import { enforceLimit } from "@/lib/rate-limit";
import { readDocumentForm, UploadError, uploadErrorResponse } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const limited = await enforceLimit("capture", auth.user.id, 12);
  if (limited) return limited;

  try {
    const { bytes, file } = await readDocumentForm(req);
    try {
      return NextResponse.json(await captureInvoice(auth.user, bytes));
    } catch (error) {
      if (!(error instanceof AIUnavailableError) && !(error instanceof QuotaExceededError && error.resource === "AI_REQUEST")) throw error;
      if (error instanceof AIUnavailableError && isAIProcessingEnabled()) {
        await reportOperationalError("ai_capture_unavailable", { route: "/api/extract", method: "POST", userId: auth.user.id });
      }
      const preview = await previewDocument(auth.user.id, bytes, file, { skipAI: true });
      return NextResponse.json({ needsReview: true, documentId: preview.documentId, classification: preview.classification });
    }
  } catch (error) {
    if (error instanceof QuotaExceededError) return NextResponse.json({ error: error.message }, { status: 429 });
    if (error instanceof UploadError) return uploadErrorResponse(error);
    await reportOperationalError("extraction_failed", { route: "/api/extract", method: "POST", userId: auth.user.id });
    return NextResponse.json({ error: "Extraction failed. Please try again." }, { status: 500 });
  }
}
