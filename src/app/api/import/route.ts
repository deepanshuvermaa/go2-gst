import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseImportFile } from "@/lib/bulk-import";
import { readDocumentForm, UploadError, uploadErrorResponse } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  let upload: Awaited<ReturnType<typeof readDocumentForm>>;
  try {
    upload = await readDocumentForm(req);
    if (!/\.(csv|xml|json)$/i.test(upload.file.name) || upload.bytes.includes(0)) {
      throw new UploadError("Use a UTF-8 CSV, XML, or JSON export", 415);
    }
  } catch (error) {
    return uploadErrorResponse(error);
  }

  const result = parseImportFile(upload.bytes.toString("utf8"), upload.file.name);

  if (!result.success) {
    return NextResponse.json({ error: "Failed to parse file", details: result.errors }, { status: 400 });
  }
  if (result.transactions.length > 2000) {
    return NextResponse.json({ error: "Import up to 2,000 transactions per file" }, { status: 413 });
  }

  // Batch insert transactions
  let imported = 0;
  let failed = 0;

  for (const tx of result.transactions) {
    try {
      await db.$transaction(async (database) => {
        await database.transaction.create({
          data: {
            userId: user.id,
            organizationId: user.organizationId,
            documentType: "TAX_INVOICE",
            invoiceNumber: tx.invoiceNumber,
            invoiceDate: tx.invoiceDate ? new Date(tx.invoiceDate) : null,
            sellerName: tx.sellerName,
            sellerGstin: tx.sellerGstin,
            buyerName: tx.buyerName,
            buyerGstin: tx.buyerGstin,
            subtotal: tx.amount,
            totalCgst: tx.cgst,
            totalSgst: tx.sgst,
            totalIgst: tx.igst,
            totalTax: tx.totalTax,
            grandTotal: tx.grandTotal,
            category: tx.category,
            transactionDirection: tx.direction,
            supplyType: tx.igst > 0 ? "INTER_STATE" : "INTRA_STATE",
            itcEligible: tx.direction === "EXPENSE" && !!tx.sellerGstin,
          },
        });

        // Upsert vendor
        if (tx.sellerGstin) {
          await database.vendor.upsert({
            where: { userId_gstin: { userId: user.id, gstin: tx.sellerGstin } },
            create: { userId: user.id, gstin: tx.sellerGstin, name: tx.sellerName || "Unknown", totalSpend: tx.grandTotal, transactionCount: 1, lastTransactionAt: new Date() },
            update: { totalSpend: { increment: tx.grandTotal }, transactionCount: { increment: 1 }, lastTransactionAt: new Date() },
          });
        }
      });

      imported++;
    } catch {
      failed++;
    }
  }
  if (failed) console.error({ event: "transaction_import_failed", count: failed });

  return NextResponse.json({
    imported,
    failed,
    total: result.transactions.length,
    errors: result.errors,
    format: result.format,
  });
}
