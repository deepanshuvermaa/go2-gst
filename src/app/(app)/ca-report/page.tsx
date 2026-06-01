"use client";

import { useState, useEffect } from "react";
import { Badge } from "@/components/ui";

export default function CAReportPage() {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/ca-report").then(r => r.json()).then(setReport).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

  if (loading) return <div className="space-y-4"><h1 className="text-[22px] font-semibold text-[#1a1a2e]">Monthly Report</h1><div className="h-[300px] bg-[#eef2fb] rounded-[12px] animate-pulse" /></div>;
  if (!report) return <div className="text-center py-10 text-[#94a3b8]">No data yet.</div>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">CA Report</h1>
        <p className="text-[12px] text-[#94a3b8]">{report.period} • {report.summary.billCount} transactions</p>
      </div>

      {/* Action Items */}
      {report.actions.length > 0 && (
        <div className="bg-[#fef9c3]/50 border border-[#f59e0b]/20 rounded-[12px] p-3 space-y-1.5">
          <p className="text-[12px] font-semibold text-[#a16207]">⚡ Action Required</p>
          {report.actions.map((a: string, i: number) => (
            <p key={i} className="text-[11px] text-[#a16207]">• {a}</p>
          ))}
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
        <Card label="Expenses" value={fmt(report.summary.totalExpenses)} />
        <Card label="GST Paid" value={fmt(report.summary.totalTax)} />
        <Card label="ITC Claimed" value={fmt(report.summary.itcClaimed)} color="green" />
        <Card label="ITC Lost" value={fmt(report.summary.itcLost)} color="red" />
        <Card label="Net Liability" value={fmt(report.summary.netTaxLiability)} color="red" />
        <Card label="Bills" value={String(report.summary.billCount)} />
      </div>

      {/* Savings */}
      {(report.savings.atRisk > 0 || report.savings.lost > 0) && (
        <div className="bg-gradient-to-br from-[#3b5bdb]/5 to-[#4c6ef5]/5 border border-[#3b5bdb]/20 rounded-[12px] p-3">
          <p className="text-[12px] font-semibold text-[#3b5bdb] mb-2">💡 Savings Opportunities</p>
          {report.savings.topTips.map((tip: any, i: number) => (
            <div key={i} className="flex items-start gap-2 mb-1.5">
              <span className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${tip.severity === "high" ? "bg-[#ef4444]" : "bg-[#f59e0b]"}`} />
              <span className="text-[11px] text-[#4a5568]">{tip.title}</span>
            </div>
          ))}
        </div>
      )}

      {/* Top Vendors */}
      <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-3">
        <p className="text-[12px] font-semibold text-[#1a1a2e] mb-2">Top Vendors</p>
        {report.vendors.top.map((v: any, i: number) => (
          <div key={i} className="flex justify-between py-1 border-b border-[#e2e8f0]/50 last:border-0">
            <span className="text-[11px] text-[#4a5568]">{v.name}</span>
            <span className="text-[11px] font-medium tabular-nums">{fmt(v.spend)}</span>
          </div>
        ))}
        {report.vendors.noGstinCount > 0 && (
          <p className="text-[10px] text-[#ef4444] mt-2">⚠️ {report.vendors.noGstinCount} bills from unregistered vendors (no ITC)</p>
        )}
      </div>

      {/* Deadlines */}
      <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-3">
        <p className="text-[12px] font-semibold text-[#1a1a2e] mb-2">Upcoming Deadlines</p>
        <div className="flex justify-between py-1"><span className="text-[11px] text-[#4a5568]">GSTR-1</span><span className="text-[11px] font-medium">{new Date(report.deadlines.gstr1).toLocaleDateString("en-IN")}</span></div>
        <div className="flex justify-between py-1"><span className="text-[11px] text-[#4a5568]">GSTR-3B</span><span className="text-[11px] font-medium">{new Date(report.deadlines.gstr3b).toLocaleDateString("en-IN")}</span></div>
      </div>
    </div>
  );
}

function Card({ label, value, color }: { label: string; value: string; color?: string }) {
  const c = color === "green" ? "text-[#22c55e]" : color === "red" ? "text-[#ef4444]" : "text-[#1a1a2e]";
  return (
    <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-2.5">
      <p className="text-[9px] font-medium text-[#94a3b8] uppercase">{label}</p>
      <p className={`text-[15px] font-semibold ${c} tabular-nums mt-0.5`}>{value}</p>
    </div>
  );
}
