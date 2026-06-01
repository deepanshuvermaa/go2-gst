import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const transactions = await db.transaction.findMany({ where: { userId: user.id } });

  const income = transactions.filter((t: any) => t.transactionDirection === "INCOME");
  const expenses = transactions.filter((t: any) => t.transactionDirection === "EXPENSE");

  const totalIncome = income.reduce((s: number, t: any) => s + Number(t.subtotal || t.grandTotal || 0), 0);
  const totalExpenses = expenses.reduce((s: number, t: any) => s + Number(t.subtotal || t.grandTotal || 0), 0);
  const totalTaxPaid = transactions.reduce((s: number, t: any) => s + Number(t.totalTax || 0), 0);
  const itcClaimed = transactions.filter((t: any) => t.itcEligible).reduce((s: number, t: any) => s + Number(t.totalTax || 0), 0);

  // Category-wise breakdown
  const expenseByCategory: Record<string, number> = {};
  for (const t of expenses) {
    const cat = (t as any).category || "Uncategorized";
    expenseByCategory[cat] = (expenseByCategory[cat] || 0) + Number((t as any).grandTotal || 0);
  }

  const pl = {
    revenue: totalIncome,
    expenses: totalExpenses,
    gstPaid: totalTaxPaid,
    itcRecovered: itcClaimed,
    netGstCost: totalTaxPaid - itcClaimed,
    grossProfit: totalIncome - totalExpenses,
    netProfit: totalIncome - totalExpenses - (totalTaxPaid - itcClaimed),
    expenseByCategory,
  };

  const balanceSheet = {
    assets: { cashAndBank: totalIncome - totalExpenses, receivables: 0, itcBalance: itcClaimed },
    liabilities: { gstPayable: Math.max(0, totalTaxPaid - itcClaimed), payables: 0 },
    equity: { capital: 0, retainedEarnings: pl.netProfit },
  };

  return NextResponse.json({ pl, balanceSheet, period: { transactions: transactions.length } });
}
