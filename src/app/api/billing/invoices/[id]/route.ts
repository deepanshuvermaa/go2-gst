import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { renderBillingInvoice } from "@/lib/billing-invoices";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const invoice = await db.billingInvoice.findFirst({ where: { paymentId: id, userId: auth.user.id } });
  if (!invoice) return NextResponse.json({ error: "Invoice unavailable" }, { status: 404 });
  return new NextResponse(renderBillingInvoice(invoice), { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Disposition": `attachment; filename="${invoice.number.replaceAll("/", "-")}.html"`,
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  } });
}
