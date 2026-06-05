import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [vendors, transactions] = await Promise.all([
    db.vendor.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
    }),
    db.transaction.findMany({
      where: { userId: user.id, sellerGstin: { not: null } },
      select: {
        sellerGstin: true,
        lineItems: {
          select: {
            description: true,
            hsnCode: true,
            productType: true,
            taxableValue: true,
            cgstAmount: true,
            sgstAmount: true,
            igstAmount: true,
            lineTotal: true,
          },
        },
      },
    }),
  ]);

  // Build product breakdown per vendor GSTIN
  const productsByVendor = new Map<
    string,
    Map<
      string,
      {
        description: string;
        totalSpend: number;
        totalTax: number;
        count: number;
        productType: string;
        hsnCode: string | null;
      }
    >
  >();

  for (const tx of transactions) {
    if (!tx.sellerGstin) continue;
    if (!productsByVendor.has(tx.sellerGstin)) {
      productsByVendor.set(tx.sellerGstin, new Map());
    }
    const vendorProducts = productsByVendor.get(tx.sellerGstin)!;

    for (const li of tx.lineItems) {
      // Group by HSN code if available, else normalised description
      const key = li.hsnCode || li.description?.toLowerCase().trim().slice(0, 40) || "unknown";
      const displayName = li.description || (li.hsnCode ? `HSN ${li.hsnCode}` : "Unknown Item");

      if (!vendorProducts.has(key)) {
        vendorProducts.set(key, {
          description: displayName,
          totalSpend: 0,
          totalTax: 0,
          count: 0,
          productType: li.productType || "GOODS",
          hsnCode: li.hsnCode,
        });
      }
      const p = vendorProducts.get(key)!;
      // Use taxableValue if present, else fall back to lineTotal
      p.totalSpend += Number(li.taxableValue || li.lineTotal || 0);
      p.totalTax +=
        Number(li.cgstAmount || 0) + Number(li.sgstAmount || 0) + Number(li.igstAmount || 0);
      p.count++;
    }
  }

  const vendorsWithProducts = vendors.map((v) => ({
    ...v,
    products: v.gstin
      ? Array.from(productsByVendor.get(v.gstin)?.values() || [])
          .sort((a, b) => b.totalSpend - a.totalSpend)
          .slice(0, 20)
      : [],
  }));

  return NextResponse.json({ vendors: vendorsWithProducts });
}
