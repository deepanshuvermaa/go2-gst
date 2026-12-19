import { NextRequest, NextResponse } from "next/server";
import { generateInvoiceHTML } from "@/lib/invoice-pdf";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { findDuplicateBill } from "@/lib/bills";
import { parseGstRate } from "@/lib/gst-rates";
import { isGstStateCode, stateCodeFromGstin, validateGSTIN } from "@/lib/validate";
import { parseIndianDate } from "@/lib/indian-parse";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const data = await req.json();
  const invoiceNumber = typeof data.invoiceNumber === "string" ? data.invoiceNumber.trim() : "";
  if (!invoiceNumber) return NextResponse.json({ error: "Enter an invoice number" }, { status: 400 });
  const duplicate = await findDuplicateBill(auth.user.id, { transactionDirection: "INCOME", invoiceNumber });
  if (duplicate) return NextResponse.json({ error: "This sales invoice number is already saved." }, { status: 409 });

  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) return NextResponse.json({ error: "Add at least one item" }, { status: 400 });
  const interState = data.supplyType === "inter_state";
  const date = parseIndianDate(data.invoiceDate);
  if (data.invoiceDate && !date) return NextResponse.json({ error: "Enter a valid invoice date" }, { status: 400 });
  const lineItems = items.map((item: Record<string, unknown>, index: number) => {
    const quantity = Number(item.quantity) || 1;
    const rate = Number(item.rate) || 0;
    const gstRate = parseGstRate(item.gstRate, 0);
    const taxable = quantity * rate;
    const tax = taxable * gstRate / 100;
    return {
      slNo: index + 1,
      description: String(item.description || "Item"),
      hsnCode: typeof item.hsnCode === "string" ? item.hsnCode : null,
      quantity,
      unit: typeof item.unit === "string" ? item.unit : "NOS",
      unitPrice: rate,
      taxableValue: taxable,
      gstRatePercent: gstRate,
      cgstAmount: interState ? 0 : tax / 2,
      sgstAmount: interState ? 0 : tax / 2,
      igstAmount: interState ? tax : 0,
      lineTotal: taxable + tax,
    };
  });
  const subtotal = lineItems.reduce((sum: number, item: { taxableValue: number }) => sum + item.taxableValue, 0);
  const totalCgst = lineItems.reduce((sum: number, item: { cgstAmount: number }) => sum + item.cgstAmount, 0);
  const totalSgst = lineItems.reduce((sum: number, item: { sgstAmount: number }) => sum + item.sgstAmount, 0);
  const totalIgst = lineItems.reduce((sum: number, item: { igstAmount: number }) => sum + item.igstAmount, 0);
  const totalTax = totalCgst + totalSgst + totalIgst;
  const buyerGstin = typeof data.buyer?.gstin === "string" && data.buyer.gstin ? data.buyer.gstin.toUpperCase() : null;
  if (buyerGstin && !validateGSTIN(buyerGstin).valid) return NextResponse.json({ error: "Customer GST number is not valid" }, { status: 400 });
  const sellerStateCode = data.seller?.stateCode || stateCodeFromGstin(data.seller?.gstin) || auth.user.organization?.stateCode;
  const buyerStateCode = data.buyer?.stateCode || stateCodeFromGstin(buyerGstin);
  const placeOfSupplyCode = data.placeOfSupplyCode || buyerStateCode || (interState ? null : sellerStateCode);
  if ((interState && !placeOfSupplyCode) || (placeOfSupplyCode && (!isGstStateCode(placeOfSupplyCode) ||
      (sellerStateCode && (sellerStateCode !== placeOfSupplyCode) !== interState)))) {
    return NextResponse.json({ error: "Check the customer state and tax type before issuing this invoice." }, { status: 400 });
  }

  const saved = await db.transaction.create({
    data: {
      userId: auth.user.id,
      organizationId: auth.user.organizationId,
      documentType: "TAX_INVOICE",
      invoiceNumber,
      invoiceDate: date ? new Date(`${date}T00:00:00.000Z`) : new Date(),
      sellerName: data.seller?.name,
      sellerGstin: data.seller?.gstin,
      sellerState: data.seller?.state,
      sellerStateCode,
      buyerName: data.buyer?.name,
      buyerGstin,
      buyerState: data.buyer?.state,
      buyerStateCode,
      placeOfSupplyCode,
      supplyType: interState ? "INTER_STATE" : "INTRA_STATE",
      reverseCharge: !!data.reverseCharge,
      subtotal,
      totalCgst,
      totalSgst,
      totalIgst,
      totalTax,
      grandTotal: subtotal + totalTax,
      itcEligible: false,
      transactionDirection: "INCOME",
      lineItems: { create: lineItems },
    },
  });

  const html = generateInvoiceHTML(data);
  return new NextResponse(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "X-Go2GST-Sale-Id": saved.id,
  } });
}
