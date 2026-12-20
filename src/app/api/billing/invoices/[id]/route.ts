import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { renderBillingInvoice } from "@/lib/billing-invoices";
import { getCheckoutConfig, paymentRefunds } from "@/lib/razorpay";
import { enforceLimit } from "@/lib/rate-limit";
import { reportOperationalError } from "@/lib/operational-errors";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const invoice = await db.billingInvoice.findFirst({ where: { paymentId: id, userId: auth.user.id } });
  if (!invoice) return NextResponse.json({ error: "Invoice unavailable" }, { status: 404 });
  if (request.nextUrl.searchParams.get("refunds") === "1") {
    const limited = await enforceLimit("refund-status", auth.user.id, 10);
    if (limited) return limited;
    const headers = { "Cache-Control": "private, no-store" };
    const config = getCheckoutConfig();
    if (!config) return NextResponse.json({ error: "Refund lookup unavailable" }, { status: 503, headers });
    try {
      const refunds = await paymentRefunds(config, invoice.paymentId, invoice.totalPaise);
      return NextResponse.json({ refunds }, { headers });
    } catch {
      await reportOperationalError("request_failed", { route: "/api/billing/invoices/[id]", method: "GET" });
      return NextResponse.json({ error: "Unable to confirm refund status" }, { status: 502, headers });
    }
  }
  return new NextResponse(renderBillingInvoice(invoice), { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Disposition": `attachment; filename="${invoice.number.replaceAll("/", "-")}.html"`,
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  } });
}
