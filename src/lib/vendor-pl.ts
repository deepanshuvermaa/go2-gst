import { db } from "./db";

interface MonthlyPL {
  month: number;
  year: number;
  income: number;
  expenses: number;
  netProfit: number;
  gstCollected: number;
  gstPaid: number;
  netGST: number;
  categoryBreakdown: { category: string; amount: number }[];
}

export async function getMonthlyPL(userId: string, month: number, year: number, invoiceDate: { gte: Date; lt: Date }): Promise<MonthlyPL> {
  const transactions = await db.transaction.findMany({
    where: { userId, invoiceDate },
    select: { transactionDirection: true, grandTotal: true, subtotal: true, totalCgst: true, totalSgst: true, totalIgst: true, category: true },
  });

  const income = transactions.filter((t) => t.transactionDirection === "INCOME").reduce((s, t) => s + Number(t.grandTotal || 0), 0);
  const expenses = transactions.filter((t) => t.transactionDirection === "EXPENSE").reduce((s, t) => s + Number(t.grandTotal || 0), 0);
  const gstCollected = transactions.filter((t) => t.transactionDirection === "INCOME").reduce((s, t) => s + Number(t.totalCgst || 0) + Number(t.totalSgst || 0) + Number(t.totalIgst || 0), 0);
  const gstPaid = transactions.filter((t) => t.transactionDirection === "EXPENSE").reduce((s, t) => s + Number(t.totalCgst || 0) + Number(t.totalSgst || 0) + Number(t.totalIgst || 0), 0);

  // Category breakdown
  const catMap = new Map<string, number>();
  for (const t of transactions.filter((t) => t.transactionDirection === "EXPENSE")) {
    const cat = t.category || "Uncategorized";
    catMap.set(cat, (catMap.get(cat) || 0) + Number(t.grandTotal || 0));
  }

  return {
    month, year, income, expenses,
    netProfit: income - expenses,
    gstCollected, gstPaid,
    netGST: gstCollected - gstPaid,
    categoryBreakdown: Array.from(catMap.entries()).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  };
}
