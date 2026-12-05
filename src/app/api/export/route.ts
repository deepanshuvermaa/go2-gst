import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

function csvText(value: string | null) {
  const text = value ?? "";
  const escaped = /^[\s\u0000-\u001f]*[=+\-@]/.test(text) ? "'" + text : text;
  return '"' + escaped.replaceAll('"', '""') + '"';
}

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const format = req.nextUrl.searchParams.get("format") || "csv";
  const requestedType = req.nextUrl.searchParams.get("type") ?? "transactions";
  const type = /^[a-z0-9-]{1,32}$/i.test(requestedType) ? requestedType : "transactions";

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
        csvText(t.sellerName),
        csvText(t.sellerGstin),
        csvText(t.invoiceNumber),
        t.subtotal || 0,
        t.totalCgst || 0,
        t.totalSgst || 0,
        t.totalIgst || 0,
        t.totalTax || 0,
        t.grandTotal || 0,
        t.itcEligible ? "Yes" : "No",
        csvText(t.category),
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
