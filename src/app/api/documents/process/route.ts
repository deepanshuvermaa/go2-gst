import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforceLimit } from "@/lib/rate-limit";
import { previewDocument } from "@/lib/document-preview";
import { QuotaExceededError } from "@/lib/entitlements";
import { readDocumentForm, uploadErrorResponse } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const limited = await enforceLimit("capture", auth.user.id, 12);
  if (limited) return limited;

  try {
    const { bytes, file } = await readDocumentForm(req);
    return NextResponse.json(await previewDocument(auth.user.id, bytes, file));
  } catch (error) {
    if (error instanceof QuotaExceededError) return NextResponse.json({ error: error.message }, { status: 429 });
    return uploadErrorResponse(error);
  }
}
