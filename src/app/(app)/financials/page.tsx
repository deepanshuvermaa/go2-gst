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

  if (loading) return <div className="space-y-4"><h1 className="text-[22px] font-semibold text-[#121212]">Financial Statements</h1><div className="h-[200px] bg-[#eef1fb] rounded-[12px] animate-pulse" /></div>;

  if (!data) return <div className="text-center py-10 text-[#7c817b]">No data available. Import or scan bills first.</div>;

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-semibold text-[#121212]">Financial Statements</h1>

      <div className="flex gap-1 bg-[#eef1fb] rounded-[8px] p-1">
        <button onClick={() => setTab("pl")} className={`flex-1 py-2 text-[12px] font-medium rounded-[6px] ${tab === "pl" ? "bg-[#ffffff] text-[#121212] shadow-sm" : "text-[#7c817b]"}`}>Profit & Loss</button>
        <button onClick={() => setTab("bs")} className={`flex-1 py-2 text-[12px] font-medium rounded-[6px] ${tab === "bs" ? "bg-[#ffffff] text-[#121212] shadow-sm" : "text-[#7c817b]"}`}>Balance Sheet</button>
      </div>

      {tab === "pl" && (
        <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[12px] p-4 space-y-3">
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
            <div className="pt-3 border-t border-[#e4e6e3]">
              <p className="text-[11px] font-medium text-[#7c817b] uppercase mb-2">Expenses by Category</p>
              {Object.entries(data.pl.expenseByCategory).sort((a: any, b: any) => b[1] - a[1]).map(([cat, amt]: any) => (
                <div key={cat} className="flex justify-between py-0.5">
                  <span className="text-[12px] text-[#5f635e]">{cat}</span>
                  <span className="text-[12px] text-[#121212] tabular-nums">{fmt(amt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "bs" && (
        <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[12px] p-4 space-y-4">
          <div>
            <p className="text-[11px] font-medium text-[#1e7f4f] uppercase mb-2">Assets</p>
            <Row label="Cash & Bank" value={data.balanceSheet.assets.cashAndBank} sub />
            <Row label="ITC Balance" value={data.balanceSheet.assets.itcBalance} sub />
            <Divider />
            <Row label="Total Assets" value={data.balanceSheet.assets.cashAndBank + data.balanceSheet.assets.itcBalance} bold />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#c2410c] uppercase mb-2">Liabilities</p>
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
  const c = color === "green" ? "text-[#1e7f4f]" : color === "red" ? "text-[#c2410c]" : "text-[#121212]";
  return (
    <div className={`flex justify-between ${sub ? "pl-3" : ""}`}>
      <span className={`text-[${bold ? "13" : "12"}px] ${bold ? "font-semibold text-[#121212]" : "text-[#5f635e]"}`}>{label}</span>
      <span className={`text-[${bold ? "13" : "12"}px] ${bold ? "font-semibold" : ""} ${c} tabular-nums`}>{fmt(value)}</span>
    </div>
  );
}

function Divider() { return <div className="border-t border-[#e4e6e3]" />; }
