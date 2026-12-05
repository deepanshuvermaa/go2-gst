import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readGstr3b } from "@/lib/return-drafts";
import { requireUser } from "@/lib/auth";
import { monthRange } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { month, year } = await req.json();
  const invoiceDate = monthRange(month, year);
  if (!invoiceDate) return NextResponse.json({ error: "Invalid reporting period" }, { status: 400 });

  const draft = await db.$transaction((tx) => readGstr3b(tx, auth.user.id, invoiceDate));
  return NextResponse.json(draft, { headers: { "Cache-Control": "private, no-store" } });
}
