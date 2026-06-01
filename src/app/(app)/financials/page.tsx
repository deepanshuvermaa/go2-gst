"use client";

import { useState, useEffect } from "react";

export default function FinancialsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"pl" | "bs">("pl");

  useEffect(() => {
    fetch("/api/financials").then(r => r.json()).then(setData).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

  if (loading) return <div className="space-y-4"><h1 className="text-[22px] font-semibold text-[#1a1a2e]">Financial Statements</h1><div className="h-[200px] bg-[#eef2fb] rounded-[12px] animate-pulse" /></div>;

  if (!data) return <div className="text-center py-10 text-[#94a3b8]">No data available. Import or scan bills first.</div>;

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Financial Statements</h1>

      <div className="flex gap-1 bg-[#eef2fb] rounded-[8px] p-1">
        <button onClick={() => setTab("pl")} className={`flex-1 py-2 text-[12px] font-medium rounded-[6px] ${tab === "pl" ? "bg-[#fcfcfc] text-[#1a1a2e] shadow-sm" : "text-[#94a3b8]"}`}>Profit & Loss</button>
        <button onClick={() => setTab("bs")} className={`flex-1 py-2 text-[12px] font-medium rounded-[6px] ${tab === "bs" ? "bg-[#fcfcfc] text-[#1a1a2e] shadow-sm" : "text-[#94a3b8]"}`}>Balance Sheet</button>
      </div>

      {tab === "pl" && (
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 space-y-3">
          <Row label="Revenue (Sales)" value={data.pl.revenue} color="green" />
          <Row label="Total Expenses" value={-data.pl.expenses} color="red" />
          <Divider />
          <Row label="Gross Profit" value={data.pl.grossProfit} bold />
          <Row label="GST Paid" value={-data.pl.gstPaid} color="red" sub />
          <Row label="ITC Recovered" value={data.pl.itcRecovered} color="green" sub />
          <Row label="Net GST Cost" value={-data.pl.netGstCost} color="red" sub />
          <Divider />
          <Row label="Net Profit" value={data.pl.netProfit} bold color={data.pl.netProfit >= 0 ? "green" : "red"} />

          {Object.keys(data.pl.expenseByCategory).length > 0 && (
            <div className="pt-3 border-t border-[#e2e8f0]">
              <p className="text-[11px] font-medium text-[#94a3b8] uppercase mb-2">Expenses by Category</p>
              {Object.entries(data.pl.expenseByCategory).sort((a: any, b: any) => b[1] - a[1]).map(([cat, amt]: any) => (
                <div key={cat} className="flex justify-between py-0.5">
                  <span className="text-[12px] text-[#4a5568]">{cat}</span>
                  <span className="text-[12px] text-[#1a1a2e] tabular-nums">{fmt(amt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "bs" && (
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 space-y-4">
          <div>
            <p className="text-[11px] font-medium text-[#22c55e] uppercase mb-2">Assets</p>
            <Row label="Cash & Bank" value={data.balanceSheet.assets.cashAndBank} sub />
            <Row label="ITC Balance" value={data.balanceSheet.assets.itcBalance} sub />
            <Divider />
            <Row label="Total Assets" value={data.balanceSheet.assets.cashAndBank + data.balanceSheet.assets.itcBalance} bold />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#ef4444] uppercase mb-2">Liabilities</p>
            <Row label="GST Payable" value={data.balanceSheet.liabilities.gstPayable} sub />
            <Divider />
            <Row label="Total Liabilities" value={data.balanceSheet.liabilities.gstPayable} bold />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#3b5bdb] uppercase mb-2">Equity</p>
            <Row label="Retained Earnings" value={data.balanceSheet.equity.retainedEarnings} sub />
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, bold, color, sub }: { label: string; value: number; bold?: boolean; color?: string; sub?: boolean }) {
  const fmt = (n: number) => (n < 0 ? "-" : "") + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");
  const c = color === "green" ? "text-[#22c55e]" : color === "red" ? "text-[#ef4444]" : "text-[#1a1a2e]";
  return (
    <div className={`flex justify-between ${sub ? "pl-3" : ""}`}>
      <span className={`text-[${bold ? "13" : "12"}px] ${bold ? "font-semibold text-[#1a1a2e]" : "text-[#4a5568]"}`}>{label}</span>
      <span className={`text-[${bold ? "13" : "12"}px] ${bold ? "font-semibold" : ""} ${c} tabular-nums`}>{fmt(value)}</span>
    </div>
  );
}

function Divider() { return <div className="border-t border-[#e2e8f0]" />; }
