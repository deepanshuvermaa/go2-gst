import type { AuthUser } from "./auth";
import type { DocType } from "@prisma/client";
import { db } from "./db";
import { deleteDocument, uploadDocument } from "./storage";
import { decideITC, finishInvoice, NotAnInvoiceError, runExtractionPipeline, validateExtraction } from "./extraction-pipeline";
import { applyRules } from "./correction-rules";
import { analyzeTransaction } from "./tax-intelligence";
import { readInvoiceContent } from "./uploads";
import { validateGSTIN } from "./validate";
import { AIUnavailableError, isAIProcessingEnabled } from "./ai-provider";
import { reportOperationalError } from "./operational-errors";
import { assertCanCapture, consumeUsage } from "./entitlements";
import { BillError, findDuplicateBill } from "./bills";
import { parseIndianDate } from "./indian-parse";
import { cleanOCRText, extractText } from "./doc-ocr";
import { readInvoiceText } from "./invoice-text";

function storedDate(value: unknown) {
  const iso = parseIndianDate(value);
  return iso ? new Date(`${iso}T00:00:00.000Z`) : null;
}

export async function captureInvoice(user: Pick<AuthUser, "id" | "organizationId">, buffer: Buffer) {
  const { mimeType, content } = await readInvoiceContent(buffer);
  await assertCanCapture(user.id);
  let pendingObject: string | undefined;
  try {
    const pipeline = await readBill(user.id, buffer, content);
    const { classification, extraction } = pipeline;

    const orgId = user.organizationId || "";
    let finalExtraction = extraction;
    let appliedRuleIds: string[] = [];
    if (orgId) {
      const ruleResult = await applyRules(extraction, orgId);
      finalExtraction = ruleResult.data;
      appliedRuleIds = ruleResult.appliedRules;
    }

    const validation = appliedRuleIds.length ? validateExtraction(finalExtraction) : pipeline.validation;
    const decision = appliedRuleIds.length ? decideITC(finalExtraction, classification.document_type, validation.warnings) : pipeline.decision;
    if (!storedDate(finalExtraction.invoice_date)) {
      throw new BillError("We couldn't read the invoice date. Add the bill manually. Nothing was saved or counted as a scan.", 422);
    }
    const org = user.organizationId ? await db.organization.findUnique({ where: { id: user.organizationId }, select: { gstin: true, name: true, state: true, stateCode: true } }) : null;
    const issuedByUs = !!(org?.gstin && finalExtraction.seller?.gstin && org.gstin.toUpperCase() === finalExtraction.seller.gstin.toUpperCase());
    const direction = issuedByUs ? "INCOME" as const : "EXPENSE" as const;
    const duplicate = await findDuplicateBill(user.id, {
      transactionDirection: direction,
      invoiceNumber: finalExtraction.invoice_number,
      sellerGstin: finalExtraction.seller?.gstin,
      sellerName: finalExtraction.seller?.name,
    });
    if (duplicate) throw new BillError("This bill is already in your books. Open Bills to edit or delete the earlier copy.", 409);

    pendingObject = await uploadDocument(buffer, mimeType, user.id, user.organizationId);
    const tx = await db.$transaction(async (database) => {
      await consumeUsage(user.id, "CAPTURE", database);
      const transaction = await database.transaction.create({
        data: {
          userId: user.id,
          organizationId: user.organizationId,
          documentType: mapDocType(classification.document_type),
          documentLanguage: classification.language,
          imageUrl: pendingObject ?? null,
          invoiceNumber: finalExtraction.invoice_number,
          invoiceDate: storedDate(finalExtraction.invoice_date),
          dueDate: storedDate(finalExtraction.due_date),
          financialYear: finalExtraction.financial_year,
          sellerName: finalExtraction.seller?.name,
          sellerGstin: finalExtraction.seller?.gstin,
          sellerGstinValid: finalExtraction.seller?.gstin ? validateGSTIN(finalExtraction.seller.gstin).valid : null,
          sellerPan: finalExtraction.seller?.pan,
          sellerAddress: finalExtraction.seller?.address,
          sellerCity: finalExtraction.seller?.city,
          sellerState: finalExtraction.seller?.state,
          sellerStateCode: finalExtraction.seller?.state_code,
          sellerPhone: finalExtraction.seller?.phone,
          buyerName: finalExtraction.buyer?.name,
          buyerGstin: finalExtraction.buyer?.gstin,
          buyerGstinValid: finalExtraction.buyer?.gstin ? validateGSTIN(finalExtraction.buyer.gstin).valid : null,
          buyerPan: finalExtraction.buyer?.pan,
          buyerState: finalExtraction.buyer?.state,
          buyerStateCode: finalExtraction.buyer?.state_code,
          placeOfSupply: finalExtraction.place_of_supply,
          placeOfSupplyCode: finalExtraction.place_of_supply_code,
          supplyType: decision.supply_type,
          reverseCharge: finalExtraction.reverse_charge || false,
          irn: finalExtraction.irn,
          ackNumber: finalExtraction.ack_number,
          ackDate: storedDate(finalExtraction.ack_date),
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
          itcType: decision.itc_type,
          itcBlockedReason: decision.itc_blocked_reason,
          extractionConfidence: decision.confidence,
          amountsMatchCheck: decision.amounts_match,
          extractionWarnings: validation.warnings,
          category: finalExtraction.suggested_category,
          transactionDirection: direction,
          itcEligible: direction === "INCOME" ? false : decision.itc_eligible,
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

      if (appliedRuleIds.length) {
        await database.correctionRule.updateMany({
          where: { id: { in: appliedRuleIds }, orgId },
          data: { appliedCount: { increment: 1 } },
        });
      }
      if (direction === "EXPENSE" && finalExtraction.seller?.gstin) {
        await database.vendor.upsert({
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
      return transaction;
    });
    pendingObject = undefined;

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
      lineItems: tx.lineItems.map((li) => ({
        hsnCode: li.hsnCode,
        description: li.description,
        gstRatePercent: li.gstRatePercent ? Number(li.gstRatePercent) : null,
        taxableValue: li.taxableValue ? Number(li.taxableValue) : null,
        cgstAmount: li.cgstAmount ? Number(li.cgstAmount) : null,
        sgstAmount: li.sgstAmount ? Number(li.sgstAmount) : null,
        igstAmount: li.igstAmount ? Number(li.igstAmount) : null,
      })),
    });

    return {
      transaction: tx,
      pipeline: {
        classification,
        validation: { warnings: validation.warnings, valid: validation.valid },
        decision,
        appliedRules: appliedRuleIds,
      },
      insights,
    };
  } catch (error) {
    if (pendingObject) await deleteDocument(pendingObject).catch(() => reportOperationalError("document_cleanup_failed"));
    if (error instanceof NotAnInvoiceError) throw new BillError(error.message, 400);
    throw error;
  }
}

async function readBill(userId: string, buffer: Buffer, content: string | object[]) {
  const text = typeof content === "string"
    ? content
    : await extractText(buffer, "image").then((result) => cleanOCRText(result.text)).catch(() => "");
  const local = text.trim().length >= 40 ? readInvoiceText(text) : null;
  if (local?.reject) {
    throw new BillError("This looks like a bank statement or another non-bill. Use Bank statements for bank files.", 400);
  }
  if (local?.complete) return finishInvoice(local.classification, local.extraction);
  if (!isAIProcessingEnabled()) throw new AIUnavailableError("AI extraction is unavailable");
  return runExtractionPipeline(userId, typeof content === "string" ? content : content);
}

function mapDocType(dt: string): DocType {
  const map: Record<string, DocType> = {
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
  return Object.hasOwn(map, dt) ? map[dt] : "UNKNOWN";
}
