import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforceLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { normalizeGSTIN, ReconciliationInputError, statementPeriodPattern } from "@/lib/gstr2b";
import { findReport } from "@/lib/purchase-reconciliation";
import { prepareVendorFollowUps, listVendorFollowUps, markVendorFollowUpSent } from "@/lib/vendor-follow-ups";
import { readLimitedBody, UploadError, uploadErrorResponse } from "@/lib/uploads";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const gstin = normalizeGSTIN(auth.user.organization?.gstin);
  if (!gstin) return NextResponse.json({ followUps: [] }, { headers });
  return NextResponse.json({ followUps: await listVendorFollowUps(auth.user.id, gstin) }, { headers });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const buyerGstin = normalizeGSTIN(auth.user.organization?.gstin);
  if (!buyerGstin) return NextResponse.json({ error: "Set your business GSTIN first" }, { status: 409 });
  const limited = await enforceLimit("gst-vendor-follow-up", auth.user.id, 12);
  if (limited) return limited;
  try {
    const raw = await readLimitedBody(request, 2048);
    const body = JSON.parse(raw.toString("utf8"));
    if (body?.action === "markSent" && typeof body.id === "string" && body.id.length <= 80) {
      const changed = await markVendorFollowUpSent(body.id, auth.user.id, buyerGstin);
      return changed ? NextResponse.json({ success: true }, { headers }) : NextResponse.json({ error: "Follow-up unavailable" }, { status: 404 });
    }
    const bulk = body?.action === "prepareTopSuppliers";
    const supplierGstin = normalizeGSTIN(body?.supplierGstin);
    if ((!bulk && (body?.action !== "prepare" || !supplierGstin)) || typeof body?.period !== "string" || !statementPeriodPattern.test(body.period)) {
      return NextResponse.json({ error: "Select a valid supplier and reporting month" }, { status: 400 });
    }
    const followUps = await db.$transaction(async (tx) => {
      const report = await findReport(auth.user.id, buyerGstin, body.period, tx);
      if (!report) return [];
      const suppliers = bulk ? report.vendors.slice(0, 10).map(({ gstin }) => gstin) : [supplierGstin!];
      return prepareVendorFollowUps(tx, auth.user.id, report, suppliers);
    }, { timeout: 10_000 });
    if (!followUps.length) return NextResponse.json({ error: "No eligible supplier follow-ups for this report" }, { status: 404 });
    return NextResponse.json(bulk ? { followUps } : { followUp: followUps[0] }, { status: 201, headers });
  } catch (error) {
    if (error instanceof UploadError) return uploadErrorResponse(error);
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (error instanceof ReconciliationInputError) return NextResponse.json({ error: error.message }, { status: 422 });
    throw error;
  }
}
