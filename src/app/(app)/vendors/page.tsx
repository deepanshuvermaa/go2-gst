"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PageIntro } from "@/components/page-intro";
import { supplierRisk } from "@/lib/tax-rules";

interface Product {
  description: string;
  totalSpend: number;
  totalTax: number;
  count: number;
  productType: string;
  hsnCode: string | null;
}

interface Vendor {
  id: string;
  name: string;
  gstin: string;
  totalSpend: string | null;
  transactionCount: number;
  status: string | null;
  isRecurring: boolean;
  state: string | null;
  products: Product[];
}

interface VendorWithImpact extends Vendor {
  itcEarned: number;
  itcLost: number;
  grade: "A" | "B" | "C" | "F";
  risk: ReturnType<typeof supplierRisk>;
}

export default function VendorsPage() {
  const [vendors, setVendors] = useState<VendorWithImpact[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetch("/api/vendors"), fetch("/api/transactions?limit=200&direction=EXPENSE")])
      .then(async ([vRes, tRes]) => {
        const vData = vRes.ok ? await vRes.json() : { vendors: [] };
        const tData = tRes.ok ? await tRes.json() : { transactions: [] };

        // Calculate ITC impact per vendor
        const vendorMap = new Map<string, VendorWithImpact>();
        for (const v of vData.vendors) {
          vendorMap.set(v.gstin, { ...v, itcEarned: 0, itcLost: 0, grade: "A" as const, risk: supplierRisk({ missingCredit: 0, mismatches: 0, blockedShare: 0 }) });
        }

        for (const tx of tData.transactions || []) {
          const gstin = tx.sellerGstin;
          const tax = Number(tx.totalCgst || 0) + Number(tx.totalSgst || 0) + Number(tx.totalIgst || 0);
          if (gstin && vendorMap.has(gstin)) {
            const v = vendorMap.get(gstin)!;
            if (tx.itcEligible) v.itcEarned += tax;
            else v.itcLost += tax;
          }
        }

        // Also track unregistered purchases
        const unregisteredTax = (tData.transactions || [])
          .filter((tx: any) => !tx.sellerGstin)
          .reduce(
            (s: number, tx: any) =>
              s + Number(tx.totalCgst || 0) + Number(tx.totalSgst || 0) + Number(tx.totalIgst || 0),
            0
          );

        // Grade vendors
        for (const v of vendorMap.values()) {
          const total = v.itcEarned + v.itcLost;
          if (total === 0) v.grade = "B";
          else if (v.itcLost === 0) v.grade = "A";
          else if (v.itcLost / total < 0.3) v.grade = "B";
          else if (v.itcLost / total < 0.6) v.grade = "C";
          else v.grade = "F";
          v.risk = supplierRisk({ missingCredit: 0, mismatches: 0, blockedShare: total ? v.itcLost / total : 0 });
        }

        const sorted = Array.from(vendorMap.values()).sort((a, b) => b.itcLost - a.itcLost);

        if (unregisteredTax > 0) {
          sorted.unshift({
            id: "unregistered",
            name: "Unregistered Vendors (No GSTIN)",
            gstin: "—",
            totalSpend: null,
            transactionCount: 0,
            status: null,
            isRecurring: false,
            state: null,
            products: [],
            itcEarned: 0,
            itcLost: unregisteredTax,
            grade: "F",
            risk: supplierRisk({ missingCredit: 2, mismatches: 0, blockedShare: 1 }),
          });
        }

        setVendors(sorted);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const gradeColor = (g: string) =>
    g === "A"
      ? "text-[#1e7f4f] bg-[#1e7f4f]/10"
      : g === "B"
      ? "text-[#3b82f6] bg-[#3b82f6]/10"
      : g === "C"
      ? "text-[#b45309] bg-[#b45309]/10"
      : "text-[#c2410c] bg-[#c2410c]/10";

  if (loading)
    return (
      <div className="space-y-6">
        <PageIntro
        id="vendors"
        title="Your suppliers"
        summary="Every supplier gets a grade. A means you can claim back all the GST on their bills. F means you are losing money, usually because they have no GST number or their bills have mistakes. Tap a supplier to see what you bought."
        steps={[
          "Look for suppliers graded C or F, or marked RED.",
          "Ask them for their GST number, or for a correct tax invoice.",
          "If they cannot give one, think about buying from someone who can.",
        ]}
        question="Why does my supplier's GST number matter?"
      />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-[70px] rounded-[10px] bg-[#fff6df] animate-pulse" />
          ))}
        </div>
      </div>
    );

  return (
    <div className="space-y-5">
      <PageIntro
        id="vendors"
        title="Your suppliers"
        summary="Every supplier gets a grade. A means you can claim back all the GST on their bills. F means you are losing money, usually because they have no GST number or their bills have mistakes. Tap a supplier to see what you bought."
        steps={[
          "Look for suppliers graded C or F, or marked RED.",
          "Ask them for their GST number, or for a correct tax invoice.",
          "If they cannot give one, think about buying from someone who can.",
        ]}
        question="Why does my supplier's GST number matter?"
      />

      {vendors.length === 0 ? (
        <div className="bg-[#fff6df] rounded-[12px] p-6 text-center">
          <p className="text-[13px] text-[#5f635e]">Scan a few bills and your suppliers appear here with a grade.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {vendors.map((v) => (
            <div key={v.id} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] overflow-hidden">
              {/* Vendor row */}
              <button
                className="w-full p-3 text-left"
                onClick={() => setExpanded(expanded === v.id ? null : v.id)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${gradeColor(v.grade)}`}>
                        {v.grade}
                      </span>
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${v.risk.grade === "GREEN" ? "bg-[#e6f3ec] text-[#1e7f4f]" : v.risk.grade === "YELLOW" ? "bg-[#fff7e6] text-[#b45309]" : "bg-[#fff1e8] text-[#c2410c]"}`}>{v.risk.grade}</span>
                      <p className="text-[13px] font-medium text-[#121212] truncate">{v.name}</p>
                      {v.products.length > 0 && (
                        <span className="text-[10px] text-[#7c817b]">{v.products.length} product{v.products.length !== 1 ? "s" : ""}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className="text-[10px] text-[#7c817b] font-mono">{v.gstin}</p>
                      {v.state && <span className="text-[10px] text-[#8a5a00]">{v.state}</span>}
                    </div>
                  </div>
                  <div className="text-right">
                    {v.itcLost > 0 && (
                      <p className="text-[12px] font-semibold text-[#c2410c]">-{fmt(v.itcLost)} lost</p>
                    )}
                    {v.itcEarned > 0 && (
                      <p className="text-[11px] text-[#1e7f4f]">+{fmt(v.itcEarned)} earned</p>
                    )}
                    {v.totalSpend && (
                      <p className="text-[10px] text-[#7c817b]">{fmt(Number(v.totalSpend))} total</p>
                    )}
                  </div>
                </div>

                {v.grade === "F" && v.gstin === "—" && (
                  <p className="text-[11px] text-[#c2410c] mt-1.5 bg-[#fde8e8]/50 rounded p-1.5 text-left">
                    Switch to registered vendors (Amazon Business, Flipkart Wholesale) to claim ITC.
                  </p>
                )}
                {v.grade === "F" && v.gstin !== "—" && (
                  <p className="text-[11px] text-[#c2410c] mt-1.5 bg-[#fde8e8]/50 rounded p-1.5 text-left">
                    Check if this vendor is filing GSTR-1 — denied ITC means lost money.
                  </p>
                )}
              </button>

              {/* Product breakdown (expandable) */}
              {expanded === v.id && v.products.length > 0 && (
                <div className="border-t border-[#e4e6e3] bg-[#fff6df]/20 p-3">
                  <p className="text-[11px] font-medium text-[#5f635e] mb-2">What you bought</p>
                  <div className="space-y-1.5">
                    {v.products.map((p, i) => (
                      <div key={i} className="flex items-center justify-between text-[12px]">
                        <div className="flex-1 min-w-0">
                          <span className="text-[#121212] truncate block max-w-[200px]">{p.description}</span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={`text-[10px] px-1 py-0.5 rounded ${p.productType === "SERVICES" ? "bg-[#ede9fe] text-[#7c3aed]" : "bg-[#dcfce7] text-[#16a34a]"}`}>
                              {p.productType}
                            </span>
                            {p.hsnCode && (
                              <span className="text-[10px] text-[#7c817b] font-mono">HSN {p.hsnCode}</span>
                            )}
                            <span className="text-[10px] text-[#7c817b]">{p.count}×</span>
                          </div>
                        </div>
                        <div className="text-right ml-3 shrink-0">
                          <p className="text-[12px] font-medium text-[#121212]">{fmt(p.totalSpend)}</p>
                          {p.totalTax > 0 && (
                            <p className="text-[10px] text-[#7c817b]">+{fmt(p.totalTax)} tax</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {expanded === v.id && v.products.length === 0 && v.gstin !== "—" && (
                <div className="border-t border-[#e4e6e3] bg-[#fff6df]/20 p-3">
                  <p className="text-[11px] text-[#7c817b]">No line item data available for this vendor.</p>
                </div>
              )}
              {expanded === v.id && v.gstin !== "—" && (
                <div className="border-t border-[#e4e6e3] px-3 py-2">
                  <Link href={`/bills?vendorGstin=${encodeURIComponent(v.gstin)}`} className="text-[12px] font-medium text-[#8a5a00] underline">View bills from this supplier</Link>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
