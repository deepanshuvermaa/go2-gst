import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { analyzeTransaction, computeSavingsSummary } from "@/lib/tax-intelligence";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  const transactions = await db.transaction.findMany({
    where: { userId: user.id, transactionDirection: "EXPENSE", invoiceDate: { gte: monthStart, lte: monthEnd } },
    include: { lineItems: true },
  });

  const allTx = await db.transaction.findMany({ where: { userId: user.id }, include: { lineItems: true } });
  const vendors = await db.vendor.findMany({ where: { userId: user.id }, orderBy: { totalSpend: "desc" }, take: 5 });

  // Aggregates
  const totalExpenses = transactions.reduce((s, t: any) => s + Number(t.grandTotal || 0), 0);
  const totalTax = transactions.reduce((s, t: any) => s + Number(t.totalTax || 0), 0);
  const itcClaimed = transactions.filter((t: any) => t.itcEligible).reduce((s, t: any) => s + Number(t.totalTax || 0), 0);
  const itcLost = transactions.filter((t: any) => !t.itcEligible).reduce((s, t: any) => s + Number(t.totalTax || 0), 0);

  // Insights
  const allInsights = allTx.map((tx: any) => ({
    txId: tx.id,
    insights: analyzeTransaction({
      sellerGstin: tx.sellerGstin, sellerName: tx.sellerName, buyerGstin: tx.buyerGstin,
      category: tx.category, itcEligible: tx.itcEligible, itcBlockedReason: tx.itcBlockedReason,
      grandTotal: Number(tx.grandTotal || 0), totalTax: Number(tx.totalTax || 0), subtotal: Number(tx.subtotal || 0),
      supplyType: tx.supplyType, invoiceDate: tx.invoiceDate?.toISOString() || null, documentType: tx.documentType,
      lineItems: tx.lineItems.map((li: any) => ({ hsnCode: li.hsnCode, description: li.description, gstRatePercent: li.gstRatePercent ? Number(li.gstRatePercent) : null, taxableValue: li.taxableValue ? Number(li.taxableValue) : null, cgstAmount: li.cgstAmount ? Number(li.cgstAmount) : null, sgstAmount: li.sgstAmount ? Number(li.sgstAmount) : null, igstAmount: li.igstAmount ? Number(li.igstAmount) : null })),
    }),
  }));
  const savings = computeSavingsSummary(allInsights);

  // Deadlines
  const gstr3bDue = new Date(now.getFullYear(), now.getMonth() + 1, 20);
  const gstr1Due = new Date(now.getFullYear(), now.getMonth() + 1, 11);

  const report = {
    period: `${now.toLocaleString("en-IN", { month: "long" })} ${now.getFullYear()}`,
    summary: { totalExpenses, totalTax, itcClaimed, itcLost, billCount: transactions.length, netTaxLiability: 0 },
    savings: { atRisk: savings.totalAtRisk, lost: savings.totalLost, topTips: savings.topInsights.slice(0, 5) },
    vendors: { top: vendors.map(v => ({ name: v.name, gstin: v.gstin, spend: Number(v.totalSpend || 0) })), noGstinCount: transactions.filter((t: any) => !t.sellerGstin).length },
    deadlines: { gstr1: gstr1Due.toISOString(), gstr3b: gstr3bDue.toISOString() },
    actions: [] as string[],
  };

  // Generate action items
  if (report.vendors.noGstinCount > 0) report.actions.push(`${report.vendors.noGstinCount} bills without GSTIN — switch to registered vendors to claim ITC`);
  if (savings.totalAtRisk > 0) report.actions.push(`₹${Math.round(savings.totalAtRisk).toLocaleString("en-IN")} ITC at risk — review flagged bills`);
  if (report.summary.netTaxLiability > 0) report.actions.push("Open Monthly GST return to work out what you actually owe after sales tax and GSTR-2B credit. Do not pay the purchase-tax figure on this page.");

  return NextResponse.json(report);
}
