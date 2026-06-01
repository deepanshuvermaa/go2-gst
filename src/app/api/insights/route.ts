import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { analyzeTransaction, computeSavingsSummary, analyzeScheme } from "@/lib/tax-intelligence";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const transactions = await db.transaction.findMany({
    where: { userId: user.id },
    include: { lineItems: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  // Generate insights for each transaction
  const allInsights = transactions.map((tx: any) => ({
    txId: tx.id,
    insights: analyzeTransaction({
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
    }),
  }));

  const summary = computeSavingsSummary(allInsights);

  // Scheme analysis
  const annualTurnover = transactions.reduce((s: number, t: any) => s + Number(t.grandTotal || 0), 0) * (12 / Math.max(1, transactions.length)) * transactions.length / Math.max(1, transactions.length);
  const annualITC = transactions.filter((t: any) => t.itcEligible).reduce((s: number, t: any) => s + Number(t.totalTax || 0), 0);
  const annualTax = transactions.reduce((s: number, t: any) => s + Number(t.totalTax || 0), 0);
  const hasInterstate = transactions.some((t: any) => t.supplyType === "INTER_STATE");

  const scheme = analyzeScheme({
    annualTurnover: annualTurnover * 12,
    annualITCClaimed: annualITC * 12,
    annualTaxPaid: annualTax * 12,
    hasInterstateSales: hasInterstate,
    isServiceProvider: false,
  });

  return NextResponse.json({ summary, scheme, perBill: allInsights.filter(i => i.insights.length > 0).slice(0, 10) });
}
