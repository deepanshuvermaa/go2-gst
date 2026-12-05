import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { generateTallyXML, transactionToTallyVoucher } from "@/lib/tally-bulk";
import { requireUser } from "@/lib/auth";
import { monthRange } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { month, year } = await req.json();
  const invoiceDate = monthRange(month, year);
  if (!invoiceDate) return NextResponse.json({ error: "Invalid reporting period" }, { status: 400 });

  const transactions = await db.transaction.findMany({
    where: { userId: auth.user.id, invoiceDate },
  });

  const vouchers = transactions.map((t) => transactionToTallyVoucher({
    invoiceDate: t.invoiceDate?.toISOString().split("T")[0] || "",
    sellerName: t.sellerName || "Unknown",
    invoiceNumber: t.invoiceNumber || "",
    grandTotal: Number(t.grandTotal || 0),
    subtotal: Number(t.subtotal || 0),
    totalCgst: Number(t.totalCgst || 0),
    totalSgst: Number(t.totalSgst || 0),
    totalIgst: Number(t.totalIgst || 0),
    category: t.category || "other",
    transactionDirection: t.transactionDirection,
    sellerGstin: t.sellerGstin || undefined,
  }));

  const xml = generateTallyXML(vouchers);
  return new NextResponse(xml, { headers: { "Content-Type": "application/xml", "Content-Disposition": `attachment; filename="tally-export-${month}-${year}.xml"` } });
}
