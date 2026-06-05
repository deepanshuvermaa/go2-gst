import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const transactions = await db.transaction.findMany({
    where: { userId: user.id },
    include: { lineItems: true },
    orderBy: { invoiceDate: "desc" },
  });

  // --- Group by seller state ---
  const byStateMap = new Map<string, {
    state: string;
    count: number;
    totalAmount: number;
    totalTax: number;
    itcEligible: number;
    cgst: number;
    sgst: number;
    igst: number;
  }>();

  // --- Group by supply type ---
  const bySupplyTypeMap = new Map<string, {
    type: string;
    count: number;
    totalAmount: number;
    totalTax: number;
    itcEligible: number;
  }>();

  // --- Group by goods vs services ---
  const byProductType = {
    GOODS:    { count: 0, totalTaxable: 0, totalTax: 0, transactions: 0 },
    SERVICES: { count: 0, totalTaxable: 0, totalTax: 0, transactions: 0 },
    MIXED:    { count: 0, totalTaxable: 0, totalTax: 0, transactions: 0 },
  };

  // --- State + service cross-tab ---
  const stateServiceMap = new Map<string, {
    state: string;
    productType: string;
    count: number;
    totalAmount: number;
    totalTax: number;
  }>();

  for (const tx of transactions) {
    const state = tx.sellerState || "Unknown";
    const supplyType = tx.supplyType || "UNKNOWN";
    const grandTotal = Number(tx.grandTotal || 0);
    const cgst = Number(tx.totalCgst || 0);
    const sgst = Number(tx.totalSgst || 0);
    const igst = Number(tx.totalIgst || 0);
    const totalTax = cgst + sgst + igst;
    const itcTax = tx.itcEligible ? totalTax : 0;

    // By state
    if (!byStateMap.has(state)) {
      byStateMap.set(state, { state, count: 0, totalAmount: 0, totalTax: 0, itcEligible: 0, cgst: 0, sgst: 0, igst: 0 });
    }
    const stateData = byStateMap.get(state)!;
    stateData.count++;
    stateData.totalAmount += grandTotal;
    stateData.totalTax += totalTax;
    stateData.itcEligible += itcTax;
    stateData.cgst += cgst;
    stateData.sgst += sgst;
    stateData.igst += igst;

    // By supply type
    if (!bySupplyTypeMap.has(supplyType)) {
      bySupplyTypeMap.set(supplyType, { type: supplyType, count: 0, totalAmount: 0, totalTax: 0, itcEligible: 0 });
    }
    const supplyData = bySupplyTypeMap.get(supplyType)!;
    supplyData.count++;
    supplyData.totalAmount += grandTotal;
    supplyData.totalTax += totalTax;
    supplyData.itcEligible += itcTax;

    // Product type detection from line items
    const types = new Set(tx.lineItems.map((li) => li.productType));
    const lineItemSubtotal = tx.lineItems.reduce((s, li) => s + Number(li.taxableValue || 0), 0);
    const lineItemTax = tx.lineItems.reduce(
      (s, li) => s + Number(li.cgstAmount || 0) + Number(li.sgstAmount || 0) + Number(li.igstAmount || 0),
      0
    );

    let txProductType: "GOODS" | "SERVICES" | "MIXED";
    if (types.size === 0) {
      txProductType = "GOODS"; // default if no line items
    } else if (types.has("GOODS") && types.has("SERVICES")) {
      txProductType = "MIXED";
    } else if (types.has("SERVICES")) {
      txProductType = "SERVICES";
    } else {
      txProductType = "GOODS";
    }

    byProductType[txProductType].transactions++;
    byProductType[txProductType].totalTaxable += lineItemSubtotal || (grandTotal - totalTax);
    byProductType[txProductType].totalTax += lineItemTax || totalTax;
    byProductType[txProductType].count += tx.lineItems.length;

    // Cross-tab: state × product type
    const crossKey = `${state}::${txProductType}`;
    if (!stateServiceMap.has(crossKey)) {
      stateServiceMap.set(crossKey, { state, productType: txProductType, count: 0, totalAmount: 0, totalTax: 0 });
    }
    const cross = stateServiceMap.get(crossKey)!;
    cross.count++;
    cross.totalAmount += grandTotal;
    cross.totalTax += totalTax;
  }

  return NextResponse.json({
    byState: Array.from(byStateMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    bySupplyType: Array.from(bySupplyTypeMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    byProductType,
    stateServiceCrossTab: Array.from(stateServiceMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    total: transactions.length,
  });
}
