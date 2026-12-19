import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseImportFile } from "@/lib/bulk-import";
import { findDuplicateBill } from "@/lib/bills";
import { stateCodeFromGstin, validateGSTIN } from "@/lib/validate";
import { readDocumentForm, UploadError, uploadErrorResponse } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  let upload: Awaited<ReturnType<typeof readDocumentForm>>;
  try {
    upload = await readDocumentForm(req);
    if (!/\.(csv|xml|json)$/i.test(upload.file.name) || upload.bytes.includes(0)) {
      throw new UploadError("Use a UTF-8 CSV or Tally XML export", 415);
    }
  } catch (error) {
    return uploadErrorResponse(error);
  }

  const result = parseImportFile(upload.bytes.toString("utf8"), upload.file.name);

  if (!result.success) {
    return NextResponse.json({ error: result.errors[0] || "Failed to parse file", details: result.errors }, { status: 400 });
  }
  if (result.transactions.length > 2000) {
    return NextResponse.json({ error: "Import up to 2,000 transactions per file" }, { status: 413 });
  }

  let imported = 0;
  let skipped = 0;
  let failed = result.errors.length;
  const warnings: string[] = [];

  for (const tx of result.transactions) {
    try {
      const sale = tx.direction === "INCOME";
      const partyGstin = sale ? tx.buyerGstin : tx.sellerGstin;
      if (partyGstin && !validateGSTIN(partyGstin).valid) {
        failed++;
        result.errors.push(`Invoice ${tx.invoiceNumber || "(unnumbered)"}: check the party GSTIN.`);
        continue;
      }
      const duplicate = await findDuplicateBill(user.id, {
        transactionDirection: tx.direction,
        invoiceNumber: tx.invoiceNumber,
        sellerGstin: tx.sellerGstin,
        sellerName: tx.sellerName,
      });
      if (duplicate) {
        skipped++;
        continue;
      }
      const org = user.organization;
      const orgState = org?.stateCode || stateCodeFromGstin(org?.gstin);
      const buyerGstin = sale ? tx.buyerGstin : org?.gstin;
      const buyerStateCode = sale ? stateCodeFromGstin(buyerGstin) : orgState;
      const sellerStateCode = sale ? orgState : stateCodeFromGstin(tx.sellerGstin);
      const placeOfSupplyCode = tx.placeOfSupplyCode || buyerStateCode || (tx.igst ? null : orgState);
      const interState = tx.igst > 0 || !!(sellerStateCode && placeOfSupplyCode && sellerStateCode !== placeOfSupplyCode);
      if ((interState && (tx.cgst || tx.sgst)) || (tx.igst && sellerStateCode && placeOfSupplyCode === sellerStateCode)) {
        failed++;
        result.errors.push(`Invoice ${tx.invoiceNumber || "(unnumbered)"}: GST amounts conflict with the place of supply.`);
        continue;
      }
      await db.$transaction(async (database) => {
        await database.transaction.create({
          data: {
            userId: user.id,
            organizationId: user.organizationId,
            documentType: "TAX_INVOICE",
            invoiceNumber: tx.invoiceNumber,
            invoiceDate: tx.invoiceDate ? new Date(`${tx.invoiceDate}T00:00:00.000Z`) : null,
            sellerName: tx.direction === "INCOME" ? org?.name : tx.sellerName,
            sellerGstin: tx.direction === "INCOME" ? org?.gstin : tx.sellerGstin,
            sellerState: tx.direction === "INCOME" ? org?.state : undefined,
            sellerStateCode,
            buyerName: sale ? tx.buyerName : org?.name,
            buyerGstin,
            buyerState: tx.direction === "INCOME" ? undefined : org?.state,
            buyerStateCode,
            placeOfSupplyCode,
            subtotal: tx.amount,
            totalCgst: tx.cgst,
            totalSgst: tx.sgst,
            totalIgst: tx.igst,
            totalTax: tx.totalTax,
            grandTotal: tx.grandTotal,
            category: tx.category,
            transactionDirection: tx.direction,
            supplyType: interState ? "INTER_STATE" : "INTRA_STATE",
            itcEligible: tx.direction === "EXPENSE" && !!tx.sellerGstin,
            lineItems: tx.hsnCode || tx.amount ? {
              create: [{
                slNo: 1,
                description: tx.description,
                hsnCode: tx.hsnCode,
                quantity: 1,
                unit: "NOS",
                taxableValue: tx.amount,
                gstRatePercent: tx.amount ? Math.round((tx.totalTax / tx.amount) * 10000) / 100 : 0,
                cgstAmount: tx.cgst,
                sgstAmount: tx.sgst,
                igstAmount: tx.igst,
                lineTotal: tx.grandTotal,
              }],
            } : undefined,
          },
        });

        if (tx.sellerGstin && tx.direction === "EXPENSE") {
          await database.vendor.upsert({
            where: { userId_gstin: { userId: user.id, gstin: tx.sellerGstin } },
            create: { userId: user.id, gstin: tx.sellerGstin, name: tx.sellerName || "Unknown", totalSpend: tx.grandTotal, transactionCount: 1, lastTransactionAt: new Date() },
            update: { totalSpend: { increment: tx.grandTotal }, transactionCount: { increment: 1 }, lastTransactionAt: new Date() },
          });
        }
      });

      imported++;
      if (sale && !placeOfSupplyCode) warnings.push(`Sale ${tx.invoiceNumber || "(unnumbered)"}: add the place of supply on Bills before preparing GSTR-1.`);
    } catch {
      failed++;
      result.errors.push(`Invoice ${tx.invoiceNumber || "(unnumbered)"} could not be saved.`);
    }
  }
  if (failed) console.error({ event: "transaction_import_failed", count: failed });

  return NextResponse.json({
    imported,
    skipped,
    failed,
    total: imported + skipped + failed,
    errors: result.errors,
    warnings,
    format: result.format,
  });
}
