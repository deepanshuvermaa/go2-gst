import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { classifyBlockedCredit } from "@/lib/tax-rules";
import { validateGSTIN } from "@/lib/validate";

const DEMO = [
  { seller: "Canteen Services", category: "food & beverage", description: "Team lunch", tax: 500, gstin: "27AABCU9603R1ZN" },
  { seller: "City Motors", category: "motor vehicle", description: "Honda car service", tax: 3600, gstin: "27AABCU9603R1ZN" },
  { seller: "Atlas Office Systems", category: "office equipment", description: "Laptop", tax: 18000, gstin: "27AABCU9603R1ZN" },
  { seller: "Cash supplier", category: "office supplies", description: "Stationery", tax: 180, gstin: null },
];

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const bills = await db.transaction.findMany({
    where: { userId: auth.user.id, transactionDirection: "EXPENSE" },
    select: { id: true, sellerName: true, sellerGstin: true, category: true, totalTax: true, itcEligible: true, itcBlockedReason: true, documentType: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const demo = bills.length === 0;
  const rows = demo
    ? DEMO.map((bill, index) => {
      const credit = classifyBlockedCredit({
        category: bill.category, description: bill.description, documentType: "tax_invoice",
        sellerGstinValid: !!bill.gstin,
      });
      return {
        id: `demo-${index}`, seller: bill.seller, tax: bill.tax, itcEligible: credit.itcEligible,
        reason: credit.itcEligible ? credit.reason : `${credit.reason} (${credit.legalCitation})`,
      };
    })
    : bills.map((bill) => {
      const credit = classifyBlockedCredit({
        category: bill.category, documentType: (bill.documentType || "UNKNOWN").toLowerCase(),
        sellerGstinValid: !!(bill.sellerGstin && validateGSTIN(bill.sellerGstin).valid),
      });
      const itcEligible = !!bill.itcEligible && credit.itcEligible;
      return {
        id: bill.id, seller: bill.sellerName || "Unknown supplier", tax: Number(bill.totalTax || 0), itcEligible,
        reason: itcEligible ? (bill.itcBlockedReason || "Claim after GSTR-2B match.") : (credit.itcEligible ? (bill.itcBlockedReason || "This bill cannot give GST credit.") : `${credit.reason} (${credit.legalCitation})`),
      };
    });
  const blocked = rows.filter((row) => !row.itcEligible).reduce((sum, row) => sum + row.tax, 0);
  const claimable = rows.filter((row) => row.itcEligible).reduce((sum, row) => sum + row.tax, 0);
  return NextResponse.json({ demo, blocked, claimable, rows }, { headers: { "Cache-Control": "private, no-store" } });
}
