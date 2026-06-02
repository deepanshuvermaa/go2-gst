"use client";

import { useState } from "react";
import { Button, Badge } from "@/components/ui";

interface GSTR3BSummary {
  outward: { taxable: number; cgst: number; sgst: number; igst: number };
  inward_rcm: { taxable: number; cgst: number; sgst: number; igst: number };
  itc: { cgst: number; sgst: number; igst: number };
  net: { cgst: number; sgst: number; igst: number; total: number };
}

export default function ReportsPage() {
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [summary, setSummary] = useState<GSTR3BSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const generate = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/gstr3b", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: "self", month, year }),
      });
      if (res.ok) {
        const data = await res.json();
        // Map raw GSTR-3B JSON to readable summary
        setSummary({
          outward: {
            taxable: data.sup_details?.osup_det?.txval || 0,
            cgst: data.sup_details?.osup_det?.camt || 0,
            sgst: data.sup_details?.osup_det?.samt || 0,
            igst: data.sup_details?.osup_det?.iamt || 0,
          },
          inward_rcm: {
            taxable: data.sup_details?.isup_rev?.txval || 0,
            cgst: data.sup_details?.isup_rev?.camt || 0,
            sgst: data.sup_details?.isup_rev?.samt || 0,
            igst: data.sup_details?.isup_rev?.iamt || 0,
          },
          itc: {
            cgst: data.itc_elg?.itc_avl?.[0]?.camt || 0,
            sgst: data.itc_elg?.itc_avl?.[0]?.samt || 0,
            igst: data.itc_elg?.itc_avl?.[0]?.iamt || 0,
          },
          net: {
            cgst: Math.max(0, (data.sup_details?.osup_det?.camt || 0) - (data.itc_elg?.itc_avl?.[0]?.camt || 0)),
            sgst: Math.max(0, (data.sup_details?.osup_det?.samt || 0) - (data.itc_elg?.itc_avl?.[0]?.samt || 0)),
            igst: Math.max(0, (data.sup_details?.osup_det?.iamt || 0) - (data.itc_elg?.itc_avl?.[0]?.iamt || 0)),
            total: 0,
          },
        });
        if (summary) summary.net.total = summary.net.cgst + summary.net.sgst + summary.net.igst;
      }
    } catch {}
    setLoading(false);
  };

  const downloadJSON = async (type: "gstr1" | "gstr3b") => {
    setDownloading(type);
    try {
      const res = await fetch(`/api/${type}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: "self", gstin: "YOUR_GSTIN", month, year }),
      });
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `${type.toUpperCase()}-${month}-${year}.json`; a.click();
      URL.revokeObjectURL(url);
    } catch {}
    setDownloading(null);
  };

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-semibold text-[#1a1a2e]">GST Returns</h1>

      {/* Period Selector */}
      <div className="flex items-center gap-2">
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-[36px] px-3 border border-[#e2e8f0] rounded-[8px] text-[13px] bg-[#fcfcfc]">
          {months.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
        </select>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-[36px] px-3 border border-[#e2e8f0] rounded-[8px] text-[13px] bg-[#fcfcfc]">
          {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <Button onClick={generate} disabled={loading}>{loading ? "Loading..." : "Generate Summary"}</Button>
      </div>

      {/* GSTR-3B Readable Summary */}
      {summary && (
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 space-y-4">
          <h2 className="text-[15px] font-semibold text-[#1a1a2e]">GSTR-3B Summary — {months[month - 1]} {year}</h2>

          {/* Outward Supplies */}
          <div>
            <p className="text-[11px] font-medium text-[#94a3b8] uppercase mb-1">Your Sales (Outward Supplies)</p>
            <div className="bg-[#eef2fb] rounded-[8px] p-3 grid grid-cols-4 gap-2 text-center">
              <div><p className="text-[10px] text-[#94a3b8]">Taxable</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outward.taxable)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">CGST</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outward.cgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">SGST</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outward.sgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">IGST</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outward.igst)}</p></div>
            </div>
          </div>

          {/* ITC Available */}
          <div>
            <p className="text-[11px] font-medium text-[#22c55e] uppercase mb-1">ITC Available (Your Purchases)</p>
            <div className="bg-[#22c55e]/5 border border-[#22c55e]/10 rounded-[8px] p-3 grid grid-cols-3 gap-2 text-center">
              <div><p className="text-[10px] text-[#94a3b8]">CGST</p><p className="text-[13px] font-semibold text-[#22c55e] tabular-nums">{fmt(summary.itc.cgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">SGST</p><p className="text-[13px] font-semibold text-[#22c55e] tabular-nums">{fmt(summary.itc.sgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">IGST</p><p className="text-[13px] font-semibold text-[#22c55e] tabular-nums">{fmt(summary.itc.igst)}</p></div>
            </div>
          </div>

          {/* Net Payable */}
          <div>
            <p className="text-[11px] font-medium text-[#ef4444] uppercase mb-1">Net Tax Payable (Sales Tax − ITC)</p>
            <div className="bg-[#fde8e8]/30 border border-[#ef4444]/10 rounded-[8px] p-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><p className="text-[10px] text-[#94a3b8]">CGST</p><p className="text-[13px] font-semibold text-[#ef4444] tabular-nums">{fmt(summary.net.cgst)}</p></div>
                <div><p className="text-[10px] text-[#94a3b8]">SGST</p><p className="text-[13px] font-semibold text-[#ef4444] tabular-nums">{fmt(summary.net.sgst)}</p></div>
                <div><p className="text-[10px] text-[#94a3b8]">IGST</p><p className="text-[13px] font-semibold text-[#ef4444] tabular-nums">{fmt(summary.net.igst)}</p></div>
              </div>
              <div className="border-t border-[#ef4444]/10 mt-2 pt-2 text-center">
                <p className="text-[10px] text-[#94a3b8]">Total to Pay</p>
                <p className="text-[18px] font-bold text-[#ef4444] tabular-nums">{fmt(summary.net.cgst + summary.net.sgst + summary.net.igst)}</p>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#94a3b8]">
            💡 This is what you owe the government. Pay via GST portal → Electronic Cash Ledger before the 20th.
          </p>
        </div>
      )}

      {/* Download Buttons */}
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => downloadJSON("gstr1")} disabled={!!downloading} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3 text-left hover:bg-[#eef2fb] transition-colors">
          <p className="text-[13px] font-semibold text-[#1a1a2e]">GSTR-1</p>
          <p className="text-[11px] text-[#94a3b8]">Outward supplies JSON</p>
        </button>
        <button onClick={() => downloadJSON("gstr3b")} disabled={!!downloading} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3 text-left hover:bg-[#eef2fb] transition-colors">
          <p className="text-[13px] font-semibold text-[#1a1a2e]">GSTR-3B</p>
          <p className="text-[11px] text-[#94a3b8]">Monthly return JSON</p>
        </button>
      </div>

      {/* Export All Data */}
      <div className="bg-[#eef2fb] rounded-[12px] p-4">
        <p className="text-[13px] font-semibold text-[#1a1a2e] mb-2">Export All Data</p>
        <div className="flex gap-2">
          <a href="/api/export?format=csv" download className="flex-1 h-[36px] bg-[#fcfcfc] border border-[#e2e8f0] text-[#1a1a2e] text-[12px] font-medium rounded-[8px] inline-flex items-center justify-center hover:bg-white">
            📊 Download Excel (CSV)
          </a>
          <a href="/api/export?format=json" download className="flex-1 h-[36px] bg-[#fcfcfc] border border-[#e2e8f0] text-[#1a1a2e] text-[12px] font-medium rounded-[8px] inline-flex items-center justify-center hover:bg-white">
            📄 Download JSON
          </a>
        </div>
      </div>
    </div>
  );
}
