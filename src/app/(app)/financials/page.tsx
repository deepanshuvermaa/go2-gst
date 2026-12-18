"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PageIntro } from "@/components/page-intro";

const card = "rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6";

export default function FinancialsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab] = useState<"pl">("pl");

  useEffect(() => {
    fetch("/api/financials").then((r) => (r.ok ? r.json() : null)).then(setData).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const intro = (
    <PageIntro
      id="financials"
      title="Profit and loss"
      summary="Are you making money? This adds up your sales and your spending from the records in Go2GST. It is a simple profit view, not a formal balance sheet for a lender."
      question="How do I read my profit and loss statement?"
    />
  );

  if (loading) return <div>{intro}<div className="h-[260px] animate-pulse rounded-[16px] bg-white" /></div>;
  if (!data?.pl) return (
    <div>{intro}
      <div className={`${card} text-center`}>
        <p className="text-[16px] font-semibold">No figures yet</p>
        <p className="mt-1 text-[14px] text-[#5f635e]">Add your bills and sales, and your profit appears here automatically.</p>
        <Link href="/scan" className="mt-4 inline-block rounded-[10px] bg-[#F6B02A] px-4 py-2.5 text-[14px] font-semibold text-[#121212]">Scan a bill</Link>
      </div>
    </div>
  );

  const profit = data.pl.netProfit;
  return (
    <div className="space-y-5">
      {intro}
      <section className={`rounded-[16px] p-5 md:p-6 ${profit >= 0 ? "bg-[#121212] text-white" : "bg-[#fff1e8]"}`}>
        <p className={`text-[14px] ${profit >= 0 ? "text-white/70" : "text-[#9a3412]"}`}>{profit >= 0 ? "You made a profit of" : "You spent more than you earned, by"}</p>
        <p className="mt-1 text-[32px] font-semibold tabular-nums tracking-[-0.02em]">{fmt(Math.abs(profit))}</p>
        <p className={`mt-1 text-[13px] ${profit >= 0 ? "text-white/60" : "text-[#9a3412]"}`}>Based on the sales and bills recorded in Go2GST so far.</p>
      </section>

      {tab === "pl" && (
        <section className={`${card} space-y-2.5`}>
          <Row label="Sales" value={data.pl.revenue} />
          <Row label="Spending" value={-data.pl.expenses} />
          <Divider />
          <Row label="Profit before GST" value={data.pl.grossProfit} bold />
          <Row label="GST you paid on purchases" value={-data.pl.gstPaid} sub />
          <Row label="GST you claimed back" value={data.pl.itcRecovered} sub />
          <Row label="GST that was a real cost" value={-data.pl.netGstCost} sub />
          <Divider />
          <Row label="Profit" value={profit} bold />
          {Object.keys(data.pl.expenseByCategory).length > 0 && (
            <div className="border-t border-[#e4e6e3] pt-4">
              <h2 className="mb-2 text-[15px] font-semibold">Spending by type</h2>
              {Object.entries(data.pl.expenseByCategory).sort((a: any, b: any) => b[1] - a[1]).map(([cat, amt]: any) => (
                <div key={cat} className="flex justify-between py-1 text-[14px]"><span className="text-[#3d413c]">{cat}</span><span className="tabular-nums">{fmt(amt)}</span></div>
              ))}
            </div>
          )}
        </section>
      )}

    </div>
  );
}

function Row({ label, value, bold, sub }: { label: string; value: number; bold?: boolean; sub?: boolean }) {
  const fmt = (n: number) => (n < 0 ? "−" : "") + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");
  return (
    <div className={`flex justify-between gap-3 text-[14px] ${sub ? "pl-3" : ""}`}>
      <span className={bold ? "font-semibold" : "text-[#3d413c]"}>{label}</span>
      <span className={`tabular-nums ${bold ? "font-semibold" : ""} ${value < 0 ? "text-[#c2410c]" : ""}`}>{fmt(value)}</span>
    </div>
  );
}

function Divider() { return <div className="border-t border-[#e4e6e3]" />; }
