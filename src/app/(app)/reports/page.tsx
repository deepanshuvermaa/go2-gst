"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";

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
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const sum = (o: { cgst: number; sgst: number; igst: number; cess?: number }) => o.cgst + o.sgst + o.igst + (o.cess ?? 0);
  const collected = summary ? sum(summary.outputTax.total) : 0;
  const credit = summary ? sum(summary.netITC) : 0;
  const owe = summary ? sum(summary.netPayable) : 0;
  const card = "rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6";

  return (
    <div>
      <PageIntro
        id="reports"
        title="Monthly GST return"
        summary="See how much GST you owe this month, then download the files to upload on the GST portal. Go2GST prepares everything from the bills and sales you have recorded."
        steps={[
          "Make sure all of this month's purchase bills and sales are added in Go2GST.",
          "Pick the month below and press Work out my GST.",
          "Check the numbers. If something looks wrong, a bill is probably missing or entered twice.",
          "Download the GSTR-1 file (your sales) and upload it on gst.gov.in by the 11th.",
          "Pay what you owe and file GSTR-3B (your summary) on the portal by the 20th.",
        ]}
        question="How do I file my GST return on the GST portal step by step?"
      />
      {error && <p role="alert" className="mb-4 rounded-[12px] bg-[#fff1e8] px-4 py-3 text-[14px] text-[#9a3412]">{error}</p>}

      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1.5 text-[14px] font-medium">Month
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-11 rounded-[10px] border border-[#d9dcd8] bg-white px-3 text-[15px] font-normal">
            {months.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-[14px] font-medium">Year
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-11 rounded-[10px] border border-[#d9dcd8] bg-white px-3 text-[15px] font-normal">
            {[2024, 2025, 2026].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <Button onClick={generate} disabled={loading} className="h-11">{loading ? "Working it out" : "Work out my GST"}</Button>
      </div>

      {summary && report && (
        <section className={`${card} mt-5`} aria-live="polite">
          <h2 className="text-[16px] font-semibold">Your GST for {months[report.month - 1]} {report.year}</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
            <Figure label="GST you collected on sales" value={fmt(collected)} note={`On sales of ${fmt(summary.outputTax.taxableValue)}`} />
            <span className="hidden text-center text-[22px] text-[#7c817b] md:block" aria-hidden>−</span>
            <Figure label="GST you paid on purchases" value={fmt(credit)} note="You get this back as credit" tone="green" />
            <span className="hidden text-center text-[22px] text-[#7c817b] md:block" aria-hidden>=</span>
            <Figure label={owe > 0 ? "You pay the government" : "Nothing to pay this month"} value={fmt(owe)} note={owe > 0 ? "Pay on the GST portal by the 20th" : "Unused credit carries to next month"} tone="dark" />
          </div>
          {summary.reverseChargeTax && Object.values(summary.reverseChargeTax).some(Boolean) && (
            <p className="mt-3 text-[13px] text-[#5f635e]">Includes {fmt(sum(summary.reverseChargeTax))} of reverse-charge tax: GST you pay yourself on some services (like a lawyer or a transporter). It must be paid in cash.</p>
          )}
          <details className="mt-4 text-[14px]">
            <summary className="cursor-pointer font-medium text-[#8a5a00]">See the split between central, state and inter-state GST</summary>
            <div className="overflow-x-auto">
              <table className="mt-3 w-full min-w-[420px] text-left text-[14px]">
                <thead className="text-[13px] text-[#7c817b]"><tr><th className="py-1 font-normal"></th><th className="py-1 font-normal">CGST (centre)</th><th className="py-1 font-normal">SGST (state)</th><th className="py-1 font-normal">IGST (other state)</th></tr></thead>
                <tbody className="tabular-nums">
                  <tr className="border-t border-[#eceeeb]"><td className="py-2">Collected</td><td>{fmt(summary.outputTax.total.cgst)}</td><td>{fmt(summary.outputTax.total.sgst)}</td><td>{fmt(summary.outputTax.total.igst)}</td></tr>
                  <tr className="border-t border-[#eceeeb]"><td className="py-2">Credit</td><td>{fmt(summary.netITC.cgst)}</td><td>{fmt(summary.netITC.sgst)}</td><td>{fmt(summary.netITC.igst)}</td></tr>
                  <tr className="border-t border-[#eceeeb] font-medium"><td className="py-2">To pay</td><td>{fmt(summary.netPayable.cgst)}</td><td>{fmt(summary.netPayable.sgst)}</td><td>{fmt(summary.netPayable.igst)}</td></tr>
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      <section className={`${card} mt-5`}>
        <h2 className="text-[16px] font-semibold">Files for the GST portal</h2>
        <p className="mt-0.5 text-[14px] text-[#5f635e]">On gst.gov.in, open Returns, choose the month, and use the offline upload option.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button onClick={() => downloadJSON("gstr1")} disabled={!!downloading} className="rounded-[12px] border border-[#e4e6e3] p-4 text-left hover:border-[#121212] disabled:opacity-50">
            <p className="text-[15px] font-semibold">GSTR-1: your sales</p>
            <p className="mt-0.5 text-[13px] text-[#5f635e]">Lists every sale you made. Due by the 11th of next month.</p>
            <p className="mt-2 text-[14px] font-medium text-[#8a5a00]">{downloading === "gstr1" ? "Preparing" : "Download file"}</p>
          </button>
          <button onClick={() => downloadJSON("gstr3b")} disabled={!!downloading} className="rounded-[12px] border border-[#e4e6e3] p-4 text-left hover:border-[#121212] disabled:opacity-50">
            <p className="text-[15px] font-semibold">GSTR-3B: your summary and payment</p>
            <p className="mt-0.5 text-[13px] text-[#5f635e]">The totals above, ready for the portal. Due by the 20th.</p>
            <p className="mt-2 text-[14px] font-medium text-[#8a5a00]">{downloading === "gstr3b" ? "Preparing" : "Download file"}</p>
          </button>
        </div>
        <p className="mt-4 text-[13px] text-[#7c817b]">Want a second pair of eyes? <Link href="/ca" className="text-[#8a5a00] underline">Send this month to your accountant</Link> to approve before you file.</p>
      </section>

      <details className={`${card} mt-5`}>
        <summary className="cursor-pointer text-[15px] font-semibold">Download all my records</summary>
        <p className="mt-2 text-[14px] text-[#5f635e]">Every bill and sale you have recorded, for your own files or for an accountant.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/export?format=csv" download className="rounded-[10px] border border-[#d9dcd8] px-4 py-2 text-[14px] font-medium hover:border-[#121212]">Excel sheet (CSV)</a>
          <a href="/api/export?format=json" download className="rounded-[10px] border border-[#d9dcd8] px-4 py-2 text-[14px] font-medium hover:border-[#121212]">Data file (JSON)</a>
        </div>
      </details>
    </div>
  );
}

function Figure({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "green" | "dark" }) {
  return (
    <div className={`rounded-[12px] p-4 ${tone === "dark" ? "bg-[#121212] text-white" : tone === "green" ? "bg-[#e9f5ee]" : "bg-[#f6f7f5]"}`}>
      <p className={`text-[13px] ${tone === "dark" ? "text-white/70" : "text-[#5f635e]"}`}>{label}</p>
      <p className="mt-1 text-[24px] font-semibold tabular-nums tracking-[-0.01em]">{value}</p>
      <p className={`mt-0.5 text-[12px] ${tone === "dark" ? "text-white/60" : "text-[#7c817b]"}`}>{note}</p>
    </div>
  );
}
