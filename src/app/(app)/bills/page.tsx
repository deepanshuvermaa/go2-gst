"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Badge, Button } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";

interface LineItem {
  id: string;
  description: string | null;
  hsnCode: string | null;
  quantity: string | null;
  unitPrice: string | null;
  taxableValue: string | null;
  gstRatePercent: string | null;
  cgstAmount: string | null;
  sgstAmount: string | null;
  igstAmount: string | null;
}

interface Bill {
  id: string;
  hasOriginal: boolean;
  sellerName: string | null;
  sellerGstin: string | null;
  sellerState: string | null;
  grandTotal: string | null;
  totalCgst: string | null;
  totalSgst: string | null;
  totalIgst: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  category: string | null;
  itcEligible: boolean | null;
  supplyType: string | null;
  documentType: string;
  lineItems: LineItem[];
}

const SUPPLY_TYPES = ["INTRA_STATE", "INTER_STATE", "EXPORT", "SEZ_WITH_PAYMENT", "SEZ_WITHOUT_PAYMENT"];

export default function BillsPage() {
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);

  // Filter state
  const [filterState, setFilterState] = useState("");
  const [filterSupply, setFilterSupply] = useState("");
  const [filterProduct, setFilterProduct] = useState("");
  const [stateOptions, setStateOptions] = useState<string[]>([]);

  const fetchBills = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: "100" });
    if (filterState) params.set("state", filterState);
    if (filterSupply) params.set("supplyType", filterSupply);
    if (filterProduct) params.set("productType", filterProduct);

    fetch(`/api/transactions?${params}`)
      .then((r) => r.json())
      .then((d) => {
        const txs: Bill[] = d.transactions || [];
        setBills(txs);
        // Build unique states for filter dropdown
        const states = Array.from(new Set(txs.map((b) => b.sellerState).filter(Boolean) as string[])).sort();
        if (states.length) setStateOptions(states);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [filterState, filterSupply, filterProduct]);

  // Initial load: fetch all to populate state options
  useEffect(() => {
    fetch("/api/transactions?limit=200")
      .then((r) => r.json())
      .then((d) => {
        const txs: Bill[] = d.transactions || [];
        const states = Array.from(new Set(txs.map((b) => b.sellerState).filter(Boolean) as string[])).sort();
        setStateOptions(states);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchBills();
  }, [fetchBills]);

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);

  const activeFilters = [filterState, filterSupply, filterProduct].filter(Boolean).length;

  if (loading) {
    return (
      <div className="space-y-6">
        <PageIntro
        id="bills"
        title="Bills"
        summary="Every purchase bill you have scanned or imported. Tap a bill to check what we read. If anything is wrong, it changes your GST, so fix it here."
        question="Which bills can I claim GST back on?"
        action={<Link href="/scan" className="inline-flex h-10 items-center rounded-[10px] bg-[#F6B02A] px-4 text-[14px] font-semibold text-[#121212] hover:bg-[#e8a01c]">Scan a bill</Link>}
      />
        <div className="space-y-3">{[1, 2, 3, 4].map((i) => <div key={i} className="h-[60px] rounded-[10px] bg-[#fff6df] animate-pulse" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageIntro
        id="bills"
        title="Bills"
        summary="Every purchase bill you have scanned or imported. Tap a bill to check what we read. If anything is wrong, it changes your GST, so fix it here."
        question="Which bills can I claim GST back on?"
        action={<Link href="/scan" className="inline-flex h-10 items-center rounded-[10px] bg-[#F6B02A] px-4 text-[14px] font-semibold text-[#121212] hover:bg-[#e8a01c]">Scan a bill</Link>}
      />

      {/* Filter bar */}
      <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-[#5f635e]">Filters</span>
          {activeFilters > 0 && (
            <button
              onClick={() => { setFilterState(""); setFilterSupply(""); setFilterProduct(""); }}
              className="text-[11px] text-[#c2410c] hover:underline"
            >
              Clear all ({activeFilters})
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {/* State filter */}
          <select
            value={filterState}
            onChange={(e) => setFilterState(e.target.value)}
            className="text-[12px] border border-[#e4e6e3] rounded-[6px] px-2 py-1.5 bg-white text-[#121212] focus:outline-none focus:border-[#121212]"
          >
            <option value="">Every state</option>
            {stateOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          {/* Supply type filter */}
          <select
            value={filterSupply}
            onChange={(e) => setFilterSupply(e.target.value)}
            className="text-[12px] border border-[#e4e6e3] rounded-[6px] px-2 py-1.5 bg-white text-[#121212] focus:outline-none focus:border-[#121212]"
          >
            <option value="">Same and other state</option>
            {SUPPLY_TYPES.map((s) => (
              <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
            ))}
          </select>

          {/* Goods / Services filter */}
          <select
            value={filterProduct}
            onChange={(e) => setFilterProduct(e.target.value)}
            className="text-[12px] border border-[#e4e6e3] rounded-[6px] px-2 py-1.5 bg-white text-[#121212] focus:outline-none focus:border-[#121212]"
          >
            <option value="">Goods and services</option>
            <option value="GOODS">Goods only</option>
            <option value="SERVICES">Services only</option>
          </select>
        </div>
      </div>

      {bills.length === 0 ? (
        <div className="bg-[#fff6df] rounded-[12px] p-8 text-center">
          <p className="text-[14px] text-[#5f635e]">{activeFilters ? "No bills match the current filters." : "No bills scanned yet."}</p>
          {!activeFilters && <Link href="/scan" className="mt-3 inline-block text-[13px] font-medium text-[#8a5a00]">Scan your first bill</Link>}
        </div>
      ) : (
        <>
          <p className="text-[12px] text-[#7c817b]">{bills.length} bill{bills.length !== 1 ? "s" : ""}{activeFilters ? " (filtered)" : ""}</p>
          <div className="space-y-2">
            {bills.map((bill) => (
              <div key={bill.id} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] overflow-hidden">
                <button
                  onClick={() => setExpanded(expanded === bill.id ? null : bill.id)}
                  className="w-full p-3 flex items-center justify-between text-left"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-[13px] font-medium text-[#121212] truncate">{bill.sellerName || "Unknown"}</p>
                      {bill.itcEligible && <Badge variant="success">ITC</Badge>}
                      {!bill.sellerGstin && <Badge variant="danger">No GST number</Badge>}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-[11px] text-[#7c817b]">{bill.invoiceNumber || "—"}</span>
                      <span className="text-[11px] text-[#7c817b]">
                        {bill.invoiceDate ? new Date(bill.invoiceDate).toLocaleDateString("en-IN") : ""}
                      </span>
                      {bill.sellerState && <span className="text-[10px] bg-[#fff6df] text-[#8a5a00] px-1.5 py-0.5 rounded font-medium">{bill.sellerState}</span>}
                      {bill.supplyType && <span className="text-[10px] text-[#7c817b]">{bill.supplyType.replace(/_/g, " ")}</span>}
                      {bill.category && <Badge variant="muted">{bill.category}</Badge>}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-semibold text-[#121212] tabular-nums">
                      {bill.grandTotal ? fmt(Number(bill.grandTotal)) : "—"}
                    </p>
                    <p className="text-[11px] text-[#7c817b]">
                      GST: {fmt(Number(bill.totalCgst || 0) + Number(bill.totalSgst || 0) + Number(bill.totalIgst || 0))}
                    </p>
                  </div>
                </button>

                {expanded === bill.id && (
                  <div className="border-t border-[#e4e6e3] p-3 bg-[#fff6df]/30">
                    {bill.hasOriginal && (
                      <a href={`/api/documents/${encodeURIComponent(bill.id)}/download`} className="mb-3 inline-block text-xs font-medium text-[#8a5a00] underline">
                        Download original
                      </a>
                    )}
                    <div className="grid grid-cols-2 gap-2 text-[12px] mb-3">
                      <div><span className="text-[#7c817b]">GST number:</span> <span className="text-[#121212] font-mono">{bill.sellerGstin || "—"}</span></div>
                      <div><span className="text-[#7c817b]">Supply:</span> <span className="text-[#121212]">{bill.supplyType?.replace(/_/g, " ") || "—"}</span></div>
                      <div><span className="text-[#7c817b]">State:</span> <span className="text-[#121212]">{bill.sellerState || "—"}</span></div>
                    </div>
                    {bill.lineItems.length > 0 && (
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr className="text-[#7c817b] border-b border-[#e4e6e3]">
                            <th className="text-left py-1">Item</th>
                            <th className="text-right">HSN</th>
                            <th className="text-right">Price before GST</th>
                            <th className="text-right">GST</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bill.lineItems.map((li) => (
                            <tr key={li.id} className="border-b border-[#e4e6e3]/50">
                              <td className="py-1 text-[#121212] max-w-[150px] truncate">{li.description || "—"}</td>
                              <td className="text-right text-[#5f635e] font-mono">{li.hsnCode || "—"}</td>
                              <td className="text-right text-[#121212] tabular-nums">
                                {li.taxableValue ? fmt(Number(li.taxableValue)) : "—"}
                              </td>
                              <td className="text-right text-[#121212] tabular-nums">
                                {fmt(Number(li.cgstAmount || 0) + Number(li.sgstAmount || 0) + Number(li.igstAmount || 0))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
