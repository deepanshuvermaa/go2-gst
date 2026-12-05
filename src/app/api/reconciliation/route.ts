import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { normalizeGSTIN, parseGstr2b, ReconciliationInputError, statementPeriodPattern } from "@/lib/gstr2b";
import { findReport, saveStatement } from "@/lib/purchase-reconciliation";
import { enforceLimit } from "@/lib/rate-limit";
import { readDocumentForm, UploadError, uploadErrorResponse } from "@/lib/uploads";

const privateHeaders = { "Cache-Control": "private, no-store" };

function errorResponse(error: unknown) {
  if (error instanceof UploadError) return uploadErrorResponse(error);
  if (error instanceof ReconciliationInputError) return NextResponse.json({ error: error.message }, { status: 422 });
  if (error instanceof SyntaxError) return NextResponse.json({ error: "The selected file is not valid JSON" }, { status: 400 });
  throw error;
}

export async function GET(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const gstin = normalizeGSTIN(auth.user.organization?.gstin);
  if (!gstin) return NextResponse.json({ error: "Set a valid business GSTIN in Settings first" }, { status: 409 });
  const period = request.nextUrl.searchParams.get("period");
  if (!period || !statementPeriodPattern.test(period)) return NextResponse.json({ error: "Use a valid reporting month" }, { status: 400 });
  try {
    const report = await findReport(auth.user.id, gstin, period);
    if (!report) return NextResponse.json({ error: "No GSTR-2B statement is saved for this month" }, { status: 404, headers: privateHeaders });
    return NextResponse.json(report, { headers: privateHeaders });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const gstin = normalizeGSTIN(auth.user.organization?.gstin);
  if (!gstin) return NextResponse.json({ error: "Set a valid business GSTIN in Settings first" }, { status: 409 });
  const limited = await enforceLimit("gstr2b-import", auth.user.id, 6);
  if (limited) return limited;
  try {
    const { file, bytes } = await readDocumentForm(request);
    if (!file.name.toLowerCase().endsWith(".json") || bytes.includes(0)) throw new UploadError("Upload the GSTR-2B JSON downloaded from the GST portal", 415);
    const statement = parseGstr2b(JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")));
    if (statement.gstin !== gstin) return NextResponse.json({ error: "The statement GSTIN does not match your business profile" }, { status: 422 });
    const report = await saveStatement(auth.user.id, statement);
    return NextResponse.json(report, { headers: privateHeaders });
  } catch (error) {
    return errorResponse(error);
  }
}
