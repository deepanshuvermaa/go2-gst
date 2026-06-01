import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseImportFile, type ImportedTransaction } from "@/lib/bulk-import";
import { analyzeTransaction } from "@/lib/tax-intelligence";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "No file" }, { status: 400 });

  const content = await file.text();
  const result = parseImportFile(content, file.name);

  if (!result.success) {
    return NextResponse.json({ error: "Failed to parse file", details: result.errors }, { status: 400 });
  }

  // Batch insert transactions
  let imported = 0;
  const insights: any[] = [];

  for (const tx of result.transactions) {
    try {
      const created = await db.transaction.create({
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
        await db.vendor.upsert({
          where: { userId_gstin: { userId: user.id, gstin: tx.sellerGstin } },
          create: { userId: user.id, gstin: tx.sellerGstin, name: tx.sellerName || "Unknown", totalSpend: tx.grandTotal, transactionCount: 1, lastTransactionAt: new Date() },
          update: { totalSpend: { increment: tx.grandTotal }, transactionCount: { increment: 1 }, lastTransactionAt: new Date() },
        });
      }

      imported++;
    } catch { /* skip duplicates */ }
  }

  return NextResponse.json({
    imported,
    total: result.transactions.length,
    errors: result.errors,
    format: result.format,
  });
}
