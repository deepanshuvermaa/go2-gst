import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const format = req.nextUrl.searchParams.get("format") || "csv";
  const type = req.nextUrl.searchParams.get("type") || "transactions";

  const transactions = await db.transaction.findMany({
    where: { userId: user.id },
    include: { lineItems: true },
    orderBy: { createdAt: "desc" },
  });

  if (format === "csv") {
    const headers = "Date,Seller,GSTIN,Invoice No,Subtotal,CGST,SGST,IGST,Total Tax,Grand Total,ITC Eligible,Category,Supply Type";
    const rows = transactions.map((t: any) =>
      [
        t.invoiceDate ? new Date(t.invoiceDate).toLocaleDateString("en-IN") : "",
        `"${(t.sellerName || "").replace(/"/g, '""')}"`,
        t.sellerGstin || "",
        t.invoiceNumber || "",
        t.subtotal || 0,
        t.totalCgst || 0,
        t.totalSgst || 0,
        t.totalIgst || 0,
        t.totalTax || 0,
        t.grandTotal || 0,
        t.itcEligible ? "Yes" : "No",
        t.category || "",
        t.supplyType || "",
      ].join(",")
    );
    const csv = [headers, ...rows].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="go2gst-${type}-${Date.now()}.csv"`,
      },
    });
  }

  // JSON format
  return NextResponse.json({ transactions });
}
