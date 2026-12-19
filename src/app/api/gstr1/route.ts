import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { inspectGstr1 } from "@/lib/return-drafts";
import { requireUser } from "@/lib/auth";
import { monthRange } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const body = await req.json().catch(() => null) ?? {};
  const { month, year } = body;
  const gstin = auth.user.organization?.gstin;
  const invoiceDate = monthRange(month, year);
  if (!gstin || !invoiceDate) return NextResponse.json({ error: "Set your GSTIN in Settings and select a reporting period" }, { status: 400 });

  const filingPeriod = `${String(month).padStart(2, "0")}${year}`;
  const draft = await db.$transaction((tx) => inspectGstr1(tx, auth.user.id, invoiceDate, gstin, filingPeriod));
  const headers = { "Cache-Control": "private, no-store" };
  if (body.intent === "check") {
    return NextResponse.json({ draft: draft.json, issues: draft.issues, saleCount: draft.saleCount }, { headers });
  }
  if (draft.issues.length) {
    return NextResponse.json({ error: "Fix these sales before downloading the GSTR-1 file", issues: draft.issues }, { status: 422, headers });
  }
  return NextResponse.json(draft.json, { headers });
}
