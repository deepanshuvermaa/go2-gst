"use client";

import { useState, useEffect } from "react";
import { Badge } from "@/components/ui";

interface Vendor {
  id: string;
  name: string;
  gstin: string;
  totalSpend: string | null;
  transactionCount: number;
  status: string | null;
  isRecurring: boolean;
  state: string | null;
}

interface VendorWithImpact extends Vendor {
  itcEarned: number;
  itcLost: number;
  grade: "A" | "B" | "C" | "F";
}

export default function VendorsPage() {
  const [vendors, setVendors] = useState<VendorWithImpact[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetch("/api/vendors"), fetch("/api/transactions?limit=200")])
      .then(async ([vRes, tRes]) => {
        const vData = vRes.ok ? await vRes.json() : { vendors: [] };
        const tData = tRes.ok ? await tRes.json() : { transactions: [] };

        // Calculate ITC impact per vendor
        const vendorMap = new Map<string, VendorWithImpact>();
        for (const v of vData.vendors) {
          vendorMap.set(v.gstin, { ...v, itcEarned: 0, itcLost: 0, grade: "A" as const });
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

        // Also track unregistered purchases (no GSTIN)
        const unregisteredTax = (tData.transactions || [])
          .filter((tx: any) => !tx.sellerGstin)
          .reduce((s: number, tx: any) => s + Number(tx.totalCgst || 0) + Number(tx.totalSgst || 0) + Number(tx.totalIgst || 0) + Number(tx.grandTotal || 0) * 0.18, 0);

        // Grade vendors
        for (const v of vendorMap.values()) {
          const total = v.itcEarned + v.itcLost;
          if (total === 0) v.grade = "B";
          else if (v.itcLost === 0) v.grade = "A";
          else if (v.itcLost / total < 0.3) v.grade = "B";
          else if (v.itcLost / total < 0.6) v.grade = "C";
          else v.grade = "F";
        }

        const sorted = Array.from(vendorMap.values()).sort((a, b) => b.itcLost - a.itcLost);

        // Add unregistered "vendor" at top if significant
        if (unregisteredTax > 0) {
          sorted.unshift({
            id: "unregistered", name: "Unregistered Vendors (No GSTIN)", gstin: "—",
            totalSpend: null, transactionCount: 0, status: null, isRecurring: false, state: null,
            itcEarned: 0, itcLost: unregisteredTax, grade: "F",
          });
        }

        setVendors(sorted);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const gradeColor = (g: string) => g === "A" ? "text-[#22c55e] bg-[#22c55e]/10" : g === "B" ? "text-[#3b82f6] bg-[#3b82f6]/10" : g === "C" ? "text-[#f59e0b] bg-[#f59e0b]/10" : "text-[#ef4444] bg-[#ef4444]/10";

  if (loading) return <div className="space-y-6"><h1 className="text-[22px] font-semibold text-[#1a1a2e]">Vendor Report Card</h1><div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-[70px] rounded-[10px] bg-[#eef2fb] animate-pulse" />)}</div></div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Vendor Report Card</h1>
        <p className="text-[12px] text-[#94a3b8] mt-0.5">Which vendors are costing you ITC? Grade A = full ITC, F = losing money.</p>
      </div>

      {vendors.length === 0 ? (
        <div className="bg-[#eef2fb] rounded-[12px] p-6 text-center">
          <p className="text-[13px] text-[#4a5568]">Scan some bills to see vendor analysis.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {vendors.map((v) => (
            <div key={v.id} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3">
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${gradeColor(v.grade)}`}>{v.grade}</span>
                    <p className="text-[13px] font-medium text-[#1a1a2e] truncate">{v.name}</p>
                  </div>
                  <p className="text-[10px] text-[#94a3b8] font-mono mt-0.5">{v.gstin}</p>
                </div>
                <div className="text-right">
                  {v.itcLost > 0 && <p className="text-[12px] font-semibold text-[#ef4444]">-{fmt(v.itcLost)} lost</p>}
                  {v.itcEarned > 0 && <p className="text-[11px] text-[#22c55e]">+{fmt(v.itcEarned)} earned</p>}
                </div>
              </div>
              {v.grade === "F" && v.gstin === "—" && (
                <p className="text-[11px] text-[#ef4444] mt-1.5 bg-[#fde8e8]/50 rounded p-1.5">
                  💡 Switch to registered vendors (Amazon Business, Flipkart Wholesale) to claim this ITC.
                </p>
              )}
              {v.grade === "F" && v.gstin !== "—" && (
                <p className="text-[11px] text-[#ef4444] mt-1.5 bg-[#fde8e8]/50 rounded p-1.5">
                  💡 Check if this vendor is filing GSTR-1. If not, your ITC claims from them will be denied.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
