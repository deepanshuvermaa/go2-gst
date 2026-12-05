import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readGstr1 } from "@/lib/return-drafts";
import { requireUser } from "@/lib/auth";
import { monthRange } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { month, year } = await req.json();
  const gstin = auth.user.organization?.gstin;
  const invoiceDate = monthRange(month, year);
  if (!gstin || !invoiceDate) return NextResponse.json({ error: "Set your GSTIN in Settings and select a reporting period" }, { status: 400 });

  const filingPeriod = `${String(month).padStart(2, "0")}${year}`;
  const draft = await db.$transaction((tx) => readGstr1(tx, auth.user.id, invoiceDate, gstin, filingPeriod));
  return NextResponse.json(draft, { headers: { "Cache-Control": "private, no-store" } });
}
