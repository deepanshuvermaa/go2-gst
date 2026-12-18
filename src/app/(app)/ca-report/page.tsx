"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PageIntro } from "@/components/page-intro";

const card = "rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6";

export default function CAReportPage() {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/ca-report").then((r) => (r.ok ? r.json() : null)).then(setReport).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const intro = (
    <PageIntro
      id="ca-report"
      title="Monthly summary"
      summary="This month on one page: what you spent, the GST you can claim back, what you owe, and what to fix. Use it to check your month yourself, or show it to your accountant."
      question="Explain my monthly GST summary in simple words"
      action={<button onClick={() => window.print()} className="rounded-[10px] border border-[#d9dcd8] bg-white px-4 py-2 text-[14px] font-medium hover:border-[#121212]">Print or save as PDF</button>}
    />
  );

  if (loading) return <div>{intro}<div className="h-[300px] animate-pulse rounded-[16px] bg-white" /></div>;
  if (!report?.summary) return (
    <div>{intro}
      <div className={`${card} text-center`}>
        <p className="text-[16px] font-semibold">Nothing to summarise yet</p>
        <p className="mt-1 text-[14px] text-[#5f635e]">Scan this month's bills and your summary appears here.</p>
        <Link href="/scan" className="mt-4 inline-block rounded-[10px] bg-[#F6B02A] px-4 py-2.5 text-[14px] font-semibold text-[#121212]">Scan a bill</Link>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {intro}
      <p className="-mt-3 text-[14px] text-[#5f635e]">{report.period} · {report.summary.billCount} bills</p>

      {report.actions.length > 0 && (
        <section className="rounded-[16px] border border-[#f2d49b] bg-[#fff6df] p-5">
          <h2 className="text-[16px] font-semibold">Do these first</h2>
          <ul className="mt-2 space-y-1.5 text-[14px] text-[#3d413c]">
            {report.actions.map((a: string, i: number) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#121212]" />{a}</li>)}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="You spent" value={fmt(report.summary.totalExpenses)} />
        <Stat label="GST on your purchases" value={fmt(report.summary.totalTax)} />
        <Stat label="Estimated credit in books" value={fmt(report.summary.itcClaimed)} tone="green" note="Confirm against GSTR-2B on Monthly GST return" />
        <Stat label="GST you cannot claim" value={fmt(report.summary.itcLost)} tone="red" note="On items the law blocks, or bills without a GST number" />
        <Stat label="Work out GST to pay" value="See return" note="Open Monthly GST return. This page does not calculate the amount due." />
        <Stat label="Bills recorded" value={String(report.summary.billCount)} />
      </section>

      {report.savings.topTips?.length > 0 && (
        <section className={card}>
          <h2 className="text-[16px] font-semibold">Ways to save</h2>
          <ul className="mt-2 space-y-2 text-[14px] text-[#3d413c]">
            {report.savings.topTips.map((tip: any, i: number) => (
              <li key={i} className="flex gap-2"><span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${tip.severity === "high" ? "bg-[#c2410c]" : "bg-[#b45309]"}`} />{tip.title}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}>
          <h2 className="text-[16px] font-semibold">Where your money went</h2>
          <ul className="mt-2 divide-y divide-[#eceeeb] text-[14px]">
            {report.vendors.top.map((v: any, i: number) => (
              <li key={i} className="flex justify-between gap-3 py-2"><span className="truncate text-[#3d413c]">{v.name}</span><span className="tabular-nums">{fmt(v.spend)}</span></li>
            ))}
          </ul>
          {report.vendors.noGstinCount > 0 && (
            <p className="mt-3 text-[13px] text-[#9a3412]">{report.vendors.noGstinCount} bills are from suppliers without a GST number, so you cannot claim GST on them. Ask those suppliers for their GST number.</p>
          )}
        </section>
        <section className={card}>
          <h2 className="text-[16px] font-semibold">Coming up</h2>
          <ul className="mt-2 space-y-3 text-[14px]">
            <li className="flex justify-between gap-3"><span>Sales return (GSTR-1)</span><span className="font-medium">{new Date(report.deadlines.gstr1).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></li>
            <li className="flex justify-between gap-3"><span>Pay GST and file summary (GSTR-3B)</span><span className="font-medium">{new Date(report.deadlines.gstr3b).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></li>
          </ul>
          <Link href="/reports" className="mt-4 inline-block text-[14px] font-medium text-[#8a5a00] underline">Prepare this month's return</Link>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, tone, note }: { label: string; value: string; tone?: "green" | "red"; note?: string }) {
  return (
    <div className="rounded-[14px] border border-[#e4e6e3] bg-white p-4">
      <p className="text-[13px] text-[#5f635e]">{label}</p>
      <p className={`mt-1 text-[20px] font-semibold tabular-nums ${tone === "green" ? "text-[#1e7f4f]" : tone === "red" ? "text-[#c2410c]" : "text-[#121212]"}`}>{value}</p>
      {note && <p className="mt-0.5 text-[12px] text-[#7c817b]">{note}</p>}
    </div>
  );
}
