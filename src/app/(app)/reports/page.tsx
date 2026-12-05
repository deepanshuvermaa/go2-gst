"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";

import type { computeGSTR3B } from "@/lib/gstr3b";

type GSTR3BSummary = ReturnType<typeof computeGSTR3B>;

export default function ReportsPage() {
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [report, setReport] = useState<{ month: number; year: number; data: GSTR3BSummary } | null>(null);
  const [error, setError] = useState("");
  const summary = report?.data;
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const generate = async () => {
    setLoading(true);
    setError("");
    setReport(null);
    try {
      const res = await fetch("/api/gstr3b", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, year }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not prepare the summary");
      setReport({ month, year, data });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare the summary.");
    } finally {
      setLoading(false);
    }
  };

  const downloadJSON = async (type: "gstr1" | "gstr3b") => {
    setDownloading(type);
    setError("");
    try {
      const res = await fetch(`/api/${type}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, year }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not prepare the download");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `${type.toUpperCase()}-${month}-${year}.json`; a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare the download.");
    } finally {
      setDownloading(null);
    }
  };

  const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-semibold text-[#1a1a2e]">GST Returns</h1>

      <p className="text-sm text-slate-600">Review these drafts against your records and the GST portal before filing.</p>
      <Link className="inline-block text-sm underline" href="/ca">Send a monthly draft to your accountant</Link>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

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
      {summary && report && (
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 space-y-4">
          <h2 className="text-[15px] font-semibold text-[#1a1a2e]">GSTR-3B Summary — {months[report.month - 1]} {report.year}</h2>

          {/* Outward Supplies */}
          <div>
            <p className="text-[11px] font-medium text-[#94a3b8] uppercase mb-1">Your Sales (Outward Supplies)</p>
            <div className="bg-[#eef2fb] rounded-[8px] p-3 grid grid-cols-4 gap-2 text-center">
              <div><p className="text-[10px] text-[#94a3b8]">Taxable</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outputTax.taxableValue)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">CGST</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outputTax.total.cgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">SGST</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outputTax.total.sgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">IGST</p><p className="text-[13px] font-semibold tabular-nums">{fmt(summary.outputTax.total.igst)}</p></div>
            </div>
          </div>

          {/* ITC Available */}
          <div>
            <p className="text-[11px] font-medium text-[#22c55e] uppercase mb-1">Estimated Net Input Tax Credit</p>
            <div className="bg-[#22c55e]/5 border border-[#22c55e]/10 rounded-[8px] p-3 grid grid-cols-3 gap-2 text-center">
              <div><p className="text-[10px] text-[#94a3b8]">CGST</p><p className="text-[13px] font-semibold text-[#22c55e] tabular-nums">{fmt(summary.netITC.cgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">SGST</p><p className="text-[13px] font-semibold text-[#22c55e] tabular-nums">{fmt(summary.netITC.sgst)}</p></div>
              <div><p className="text-[10px] text-[#94a3b8]">IGST</p><p className="text-[13px] font-semibold text-[#22c55e] tabular-nums">{fmt(summary.netITC.igst)}</p></div>
            </div>
          </div>

          {/* Net Payable */}
          <div>
            <p className="text-[11px] font-medium text-[#ef4444] uppercase mb-1">Estimated Tax Balance</p>
            <div className="bg-[#fde8e8]/30 border border-[#ef4444]/10 rounded-[8px] p-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><p className="text-[10px] text-[#94a3b8]">CGST</p><p className="text-[13px] font-semibold text-[#ef4444] tabular-nums">{fmt(summary.netPayable.cgst)}</p></div>
                <div><p className="text-[10px] text-[#94a3b8]">SGST</p><p className="text-[13px] font-semibold text-[#ef4444] tabular-nums">{fmt(summary.netPayable.sgst)}</p></div>
                <div><p className="text-[10px] text-[#94a3b8]">IGST</p><p className="text-[13px] font-semibold text-[#ef4444] tabular-nums">{fmt(summary.netPayable.igst)}</p></div>
              </div>
              <div className="border-t border-[#ef4444]/10 mt-2 pt-2 text-center">
                <p className="text-[10px] text-[#94a3b8]">Estimated total</p>
                <p className="text-[18px] font-bold text-[#ef4444] tabular-nums">{fmt(Object.values(summary.netPayable).reduce((total, amount) => total + amount, 0))}</p>
                {summary.reverseChargeTax && Object.values(summary.reverseChargeTax).some(Boolean) && (
                  <p className="text-[11px] text-[#94a3b8] mt-1">Includes {fmt(Object.values(summary.reverseChargeTax).reduce((total, amount) => total + amount, 0))} reverse-charge tax, payable in cash</p>
                )}
              </div>
            </div>
          </div>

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
          <p className="text-[11px] text-[#94a3b8]">Draft calculation JSON</p>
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
