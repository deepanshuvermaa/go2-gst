import { NextRequest, NextResponse } from "next/server";
import { getMonthlyPL } from "@/lib/vendor-pl";
import { requireUser } from "@/lib/auth";
import { monthRange } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const month = Number(req.nextUrl.searchParams.get("month"));
  const year = Number(req.nextUrl.searchParams.get("year"));
  const invoiceDate = monthRange(month, year);
  if (!invoiceDate) return NextResponse.json({ error: "Invalid reporting period" }, { status: 400 });
  const pl = await getMonthlyPL(auth.user.id, month, year, invoiceDate);
  return NextResponse.json(pl);
}
