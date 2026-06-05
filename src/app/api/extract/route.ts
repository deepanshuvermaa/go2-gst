import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { uploadFile } from "@/lib/storage";
import { runExtractionPipeline } from "@/lib/extraction-pipeline";
import { applyRules } from "@/lib/correction-rules";
import { analyzeTransaction } from "@/lib/tax-intelligence";

export async function POST(req: NextRequest) {
  try {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Support both multipart/form-data (web) and application/json (Telegram bot / API)
  let buffer: Buffer;
  let mimeType = "image/jpeg";
  let fileName = "bill.jpg";
  let imageUrl = "";

  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    // Called from Telegram bot: { image: base64, mime_type?, file_name? }
    const body = await req.json();
    if (!body.image) return NextResponse.json({ error: "No image provided" }, { status: 400 });
    buffer = Buffer.from(body.image, "base64");
    mimeType = body.mime_type || "image/jpeg";
    fileName = body.file_name || "bill.jpg";
  } else {
    // Called from web form
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    buffer = Buffer.from(await file.arrayBuffer());
    mimeType = file.type || "image/jpeg";
    fileName = file.name;
  }

  // 1. Upload file to storage
  try {
    imageUrl = await uploadFile(buffer, fileName, mimeType);
  } catch {
    imageUrl = "";
  }

  // 2. Prepare content for LLM (base64 image)
  const base64 = buffer.toString("base64");
  const content = [
    { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
  ];

  // 3. Run multi-stage extraction pipeline
  const pipeline = await runExtractionPipeline(content);
  const { classification, extraction, validation, decision } = pipeline;

  // 4. Apply correction rules
  const orgId = user.organizationId || "";
  let finalExtraction = extraction;
  let appliedRuleIds: string[] = [];
  if (orgId) {
    const ruleResult = await applyRules(extraction, orgId);
    finalExtraction = ruleResult.data;
    appliedRuleIds = ruleResult.appliedRules;
  }

  // 5. Save transaction to DB
  const tx = await db.transaction.create({
    data: {
      userId: user.id,
      organizationId: user.organizationId,
      documentType: mapDocType(classification.document_type),
      documentLanguage: classification.language,
      imageUrl: imageUrl || null,
      invoiceNumber: finalExtraction.invoice_number,
      invoiceDate: finalExtraction.invoice_date ? new Date(finalExtraction.invoice_date) : null,
      dueDate: finalExtraction.due_date ? new Date(finalExtraction.due_date) : null,
      financialYear: finalExtraction.financial_year,
      sellerName: finalExtraction.seller?.name,
      sellerGstin: finalExtraction.seller?.gstin,
      sellerGstinValid: finalExtraction.seller?.gstin ? /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(finalExtraction.seller.gstin) : null,
      sellerPan: finalExtraction.seller?.pan,
      sellerAddress: finalExtraction.seller?.address,
      sellerCity: finalExtraction.seller?.city,
      sellerState: finalExtraction.seller?.state,
      sellerStateCode: finalExtraction.seller?.state_code,
      sellerPhone: finalExtraction.seller?.phone,
      buyerName: finalExtraction.buyer?.name,
      buyerGstin: finalExtraction.buyer?.gstin,
      buyerGstinValid: finalExtraction.buyer?.gstin ? /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(finalExtraction.buyer.gstin) : null,
      buyerPan: finalExtraction.buyer?.pan,
      buyerState: finalExtraction.buyer?.state,
      buyerStateCode: finalExtraction.buyer?.state_code,
      placeOfSupply: finalExtraction.place_of_supply,
      placeOfSupplyCode: finalExtraction.place_of_supply_code,
      supplyType: decision.supply_type as any,
      reverseCharge: finalExtraction.reverse_charge || false,
      irn: finalExtraction.irn,
      ackNumber: finalExtraction.ack_number,
      ackDate: finalExtraction.ack_date ? new Date(finalExtraction.ack_date) : null,
      ewbNumber: finalExtraction.ewb_number,
      subtotal: finalExtraction.totals?.subtotal,
      totalDiscount: finalExtraction.totals?.total_discount,
      totalCgst: finalExtraction.totals?.total_cgst,
      totalSgst: finalExtraction.totals?.total_sgst,
      totalIgst: finalExtraction.totals?.total_igst,
      totalCess: finalExtraction.totals?.total_cess,
      totalTax: finalExtraction.totals?.total_tax,
      roundOff: finalExtraction.totals?.round_off,
      grandTotal: finalExtraction.totals?.grand_total,
      tdsApplicable: finalExtraction.tds?.applicable || false,
      tdsSection: finalExtraction.tds?.section,
      tdsAmount: finalExtraction.tds?.amount,
      tcsApplicable: finalExtraction.tcs?.applicable || false,
      tcsSection: finalExtraction.tcs?.section,
      tcsAmount: finalExtraction.tcs?.amount,
      itcEligible: decision.itc_eligible,
      itcType: decision.itc_type,
      itcBlockedReason: decision.itc_blocked_reason,
      extractionConfidence: decision.confidence,
      amountsMatchCheck: decision.amounts_match,
      extractionWarnings: validation.warnings,
      category: finalExtraction.suggested_category,
      transactionDirection: "EXPENSE",
      paymentMode: finalExtraction.payment?.mode,
      bankName: finalExtraction.payment?.bank_name,
      ifsc: finalExtraction.payment?.ifsc,
      lineItems: {
        create: (finalExtraction.line_items || []).map((li: any, idx: number) => ({
          slNo: li.sl_no || idx + 1,
          description: li.description,
          hsnCode: li.hsn_code,
          sacCode: li.sac_code,
          productType: li.product_type === "services" ? "SERVICES" : "GOODS",
          quantity: li.quantity,
          unit: li.unit,
          unitPrice: li.unit_price,
          discountPercent: li.discount_percent,
          discountAmount: li.discount_amount,
          taxableValue: li.taxable_value,
          gstRatePercent: li.gst_rate_percent,
          cgstRate: li.cgst_rate,
          cgstAmount: li.cgst_amount,
          sgstRate: li.sgst_rate,
          sgstAmount: li.sgst_amount,
          igstRate: li.igst_rate,
          igstAmount: li.igst_amount,
          cessRate: li.cess_rate,
          cessAmount: li.cess_amount,
          lineTotal: li.line_total,
        })),
      },
    },
    include: { lineItems: true },
  });

  // 6. Upsert vendor
  if (finalExtraction.seller?.gstin) {
    await db.vendor.upsert({
      where: { userId_gstin: { userId: user.id, gstin: finalExtraction.seller.gstin } },
      create: {
        userId: user.id,
        gstin: finalExtraction.seller.gstin,
        name: finalExtraction.seller.name || "Unknown",
        tradeName: finalExtraction.seller.name,
        state: finalExtraction.seller.state,
        stateCode: finalExtraction.seller.state_code,
        address: finalExtraction.seller.address,
        phone: finalExtraction.seller.phone,
        totalSpend: finalExtraction.totals?.grand_total || 0,
        transactionCount: 1,
        lastTransactionAt: new Date(),
        categories: finalExtraction.suggested_category ? [finalExtraction.suggested_category] : [],
      },
      update: {
        name: finalExtraction.seller.name || undefined,
        totalSpend: { increment: finalExtraction.totals?.grand_total || 0 },
        transactionCount: { increment: 1 },
        lastTransactionAt: new Date(),
      },
    });
  }

  // 7. Generate tax intelligence insights
  const insights = analyzeTransaction({
    sellerGstin: tx.sellerGstin,
    sellerName: tx.sellerName,
    buyerGstin: tx.buyerGstin,
    category: tx.category,
    itcEligible: tx.itcEligible,
    itcBlockedReason: tx.itcBlockedReason,
    grandTotal: Number(tx.grandTotal || 0),
    totalTax: Number(tx.totalTax || 0),
    subtotal: Number(tx.subtotal || 0),
    supplyType: tx.supplyType,
    invoiceDate: tx.invoiceDate?.toISOString() || null,
    documentType: tx.documentType,
    lineItems: tx.lineItems.map((li: any) => ({
      hsnCode: li.hsnCode,
      description: li.description,
      gstRatePercent: li.gstRatePercent ? Number(li.gstRatePercent) : null,
      taxableValue: li.taxableValue ? Number(li.taxableValue) : null,
      cgstAmount: li.cgstAmount ? Number(li.cgstAmount) : null,
      sgstAmount: li.sgstAmount ? Number(li.sgstAmount) : null,
      igstAmount: li.igstAmount ? Number(li.igstAmount) : null,
    })),
  });

  return NextResponse.json({
    transaction: tx,
    pipeline: {
      classification,
      validation: { warnings: validation.warnings, valid: validation.valid },
      decision,
      appliedRules: appliedRuleIds,
    },
    insights,
  });

  } catch (err: any) {
    console.error("[extract] Error:", err?.message || err);
    return NextResponse.json(
      { error: err?.message || "Extraction failed. Check API keys and try again." },
      { status: 500 }
    );
  }
}

function mapDocType(dt: string): any {
  const map: Record<string, string> = {
    tax_invoice: "TAX_INVOICE",
    bill_of_supply: "BILL_OF_SUPPLY",
    credit_note: "CREDIT_NOTE",
    debit_note: "DEBIT_NOTE",
    receipt: "RECEIPT",
    upi_screenshot: "UPI_SCREENSHOT",
    bank_statement: "BANK_STATEMENT",
    salary_slip: "SALARY_SLIP",
    proforma: "PROFORMA",
    delivery_challan: "DELIVERY_CHALLAN",
  };
  return map[dt] || "UNKNOWN";
}
