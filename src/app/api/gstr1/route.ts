import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { inspectGstr1, readGstr1 } from "@/lib/return-drafts";
import { requireUser } from "@/lib/auth";
import { monthRange } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const body = await req.json();
  const { month, year } = body;
  const gstin = auth.user.organization?.gstin;
  const invoiceDate = monthRange(month, year);
  if (!gstin || !invoiceDate) return NextResponse.json({ error: "Set your GSTIN in Settings and select a reporting period" }, { status: 400 });

  const filingPeriod = `${String(month).padStart(2, "0")}${year}`;
  if (body.intent === "check" || body.intent === "download") {
    const draft = await db.$transaction((tx) => inspectGstr1(tx, auth.user.id, invoiceDate, gstin, filingPeriod));
    if (body.intent === "check") {
      return NextResponse.json({ draft: draft.json, issues: draft.issues, saleCount: draft.saleCount }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (draft.issues.length) {
      return NextResponse.json({ error: "Fix these sales before downloading the GSTR-1 file", issues: draft.issues }, { status: 422 });
    }
    return NextResponse.json(draft.json, { headers: { "Cache-Control": "private, no-store" } });
  }
  const draft = await db.$transaction((tx) => readGstr1(tx, auth.user.id, invoiceDate, gstin, filingPeriod));
  return NextResponse.json(draft, { headers: { "Cache-Control": "private, no-store" } });
}
