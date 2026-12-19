"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";
import { currentIndianMonth, filingYears } from "@/lib/reporting-period";

type Tax = { cgst: number; sgst: number; igst: number; cess?: number };
type Summary = {
  outputTax: { taxableValue: number; total: Tax };
  itcAvailable: { total: Tax };
  itcReversed: Tax;
  netITC: Tax;
  reverseChargeTax: Tax;
  netPayable: Tax;
  creditSource: "gstr2b" | "unconfirmed";
  booksCredit: Tax;
  unmatchedPurchases: number;
  pendingCreditReview: number;
  excludedSections: string[];
  statementUploaded: boolean;
};

const lastMonth = () => {
  const [year, month] = currentIndianMonth().split("-").map(Number);
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
};

export default function ReportsPage() {
  const initial = lastMonth();
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [report, setReport] = useState<{ month: number; year: number; data: Summary } | null>(null);
  const [error, setError] = useState("");
  const [issues, setIssues] = useState<{ invoice: string; message: string }[]>([]);
  const summary = report?.month === month && report.year === year ? report.data : null;
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const years = filingYears();

  const generate = async () => {
    setLoading(true);
    setError("");
    setIssues([]);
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

  const downloadGstr1 = async () => {
    setDownloading(true);
    setError("");
    setIssues([]);
    try {
      const check = await fetch("/api/gstr1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month, year, intent: "check" }) });
      const checked = await check.json();
      if (!check.ok) throw new Error(checked.error ?? "Could not check the sales file");
      if (checked.issues?.length) {
        setIssues(checked.issues);
        throw new Error("Fix the sales listed below before downloading GSTR-1.");
      }
      const res = await fetch("/api/gstr1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month, year, intent: "download" }) });
      const data = await res.json();
      if (!res.ok) {
        setIssues(data.issues || []);
        throw new Error(data.error ?? "Could not prepare the download");
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `GSTR1-${month}-${year}.json`; a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare the download.");
    } finally {
      setDownloading(false);
    }
  };

  const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const sum = (o: Tax) => o.cgst + o.sgst + o.igst + (o.cess ?? 0);
  const collected = summary ? sum(summary.outputTax.total) : 0;
  const credit = summary ? sum(summary.netITC) : 0;
  const owe = summary ? sum(summary.netPayable) : 0;
  const card = "rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6";

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setError(`${label} copied.`);
    } catch {
      setError("Copy is unavailable. Select the figures in the row to copy them manually.");
    }
  };

  return (
    <div>
      <PageIntro
        id="reports"
        title="Monthly GST return"
        summary="Prepare GSTR-1 from your sales, then copy the GSTR-3B figures into the GST portal. Credit is counted only for bills that appear in the GSTR-2B you uploaded."
        steps={[
          "Record this month's purchase bills and sales.",
          "Upload GSTR-2B on Find missing credit.",
          "Pick last month and press Work out my GST.",
          "Download GSTR-1 and upload it on gst.gov.in by the 11th.",
          "Copy the 3B figures into the portal, pay, and file by the 20th. The portal fills 3B sales tax from GSTR-1.",
        ]}
        question="How do I file my GST return on the GST portal step by step?"
      />
      {error && <p role="alert" className="mb-4 rounded-[12px] bg-[#fff1e8] px-4 py-3 text-[14px] text-[#9a3412]">{error}</p>}
      {issues.length > 0 && (
        <ul className="mb-4 list-disc space-y-1 rounded-[12px] bg-[#fff6df] px-8 py-3 text-[14px]">
          {issues.map((issue, i) => <li key={i}>{issue.message} <Link href={`/bills?direction=INCOME&year=${year}`} className="underline">Fix on Bills</Link></li>)}
        </ul>
      )}

      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1.5 text-[14px] font-medium">Month
          <select value={month} disabled={loading || downloading} onChange={(e) => { setMonth(Number(e.target.value)); setIssues([]); setError(""); setReport(null); }} className="h-11 rounded-[10px] border border-[#d9dcd8] bg-white px-3 text-[15px] font-normal">
            {months.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-[14px] font-medium">Year
          <select value={year} disabled={loading || downloading} onChange={(e) => { setYear(Number(e.target.value)); setIssues([]); setError(""); setReport(null); }} className="h-11 rounded-[10px] border border-[#d9dcd8] bg-white px-3 text-[15px] font-normal">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <Button onClick={generate} disabled={loading} className="h-11">{loading ? "Working it out" : "Work out my GST"}</Button>
      </div>

      {summary && report && (
        <section className={`${card} mt-5`} aria-live="polite">
          <h2 className="text-[16px] font-semibold">Your GST for {months[report.month - 1]} {report.year}</h2>
          {!summary.statementUploaded && (
            <p className="mt-2 text-[14px] text-[#9a3412]">Upload this month's GSTR-2B before you claim credit. Until then, claimable credit is shown as zero so you do not over-claim. Your books currently show {fmt(sum(summary.booksCredit))} of estimated credit.</p>
          )}
          {summary.statementUploaded && summary.unmatchedPurchases > 0 && (
            <p className="mt-2 text-[14px] text-[#9a3412]">{summary.unmatchedPurchases} purchase bills are not matched in GSTR-2B, so their credit is left out.</p>
          )}
          {summary.pendingCreditReview > 0 && <p className="mt-2 text-[14px] text-[#9a3412]">{summary.pendingCreditReview} matched records need manual review for timing, eligibility or reverse charge. Their credit is excluded.</p>}
          {summary.excludedSections.length > 0 && <p role="alert" className="mt-2 text-[14px] text-[#9a3412]">Partial estimate. Check these excluded GSTR-2B sections on the portal: {summary.excludedSections.join(", ")}.</p>}
          {sum(summary.reverseChargeTax) !== 0 && <p className="mt-2 text-[14px]">Cash due includes {fmt(sum(summary.reverseChargeTax))} of reverse-charge tax. Confirm payment before claiming any related credit.</p>}
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <Figure label="GST you collected on sales" value={fmt(collected)} note={`On sales of ${fmt(summary.outputTax.taxableValue)}`} />
            <Figure label="Credit confirmed in GSTR-2B" value={fmt(credit)} note="Only matched bills" tone="green" />
            <Figure label={owe > 0 ? "Estimated cash to pay" : "Nothing estimated to pay"} value={fmt(owe)} note="Copy the table below into GSTR-3B. Confirm on the portal." tone="dark" />
          </div>
        </section>
      )}

      {summary && (
        <section className={`${card} mt-5`}>
          <h2 className="text-[16px] font-semibold">Copy these figures into GSTR-3B</h2>
          <p className="mt-1 text-[14px] text-[#5f635e]">The GST portal no longer accepts a separate 3B file from this app. Open GSTR-3B on gst.gov.in and type or paste each figure. Sales tax should match the GSTR-1 you filed.</p>
          <div className="overflow-x-auto">
          <table className="mt-4 w-full min-w-[520px] text-left text-[14px]">
            <thead className="text-[13px] text-[#7c817b]"><tr><th className="py-1 font-normal">Table</th><th>IGST</th><th>CGST</th><th>SGST</th><th>Cess</th><th></th></tr></thead>
            <tbody className="tabular-nums">
              <CopyRow label="3.1 Outward tax" tax={summary.outputTax.total} onCopy={copy} />
              <CopyRow label="3.1(d) Reverse charge" tax={summary.reverseChargeTax} onCopy={copy} />
              <CopyRow label="4A ITC available" tax={summary.itcAvailable.total} onCopy={copy} />
              <CopyRow label="4B ITC reversed" tax={summary.itcReversed} onCopy={copy} />
              <CopyRow label="4C Net ITC" tax={summary.netITC} onCopy={copy} />
              <CopyRow label="Tax payable in cash" tax={summary.netPayable} onCopy={copy} />
            </tbody>
          </table>
          </div>
        </section>
      )}

      <section className={`${card} mt-5`}>
        <h2 className="text-[16px] font-semibold">GSTR-1 file for the GST portal</h2>
        <p className="mt-0.5 text-[14px] text-[#5f635e]">We check invoice numbers, HSN codes, state codes and Table 13 before download. Test the file in the GSTN offline tool before you rely on it for filing.</p>
        <button onClick={() => void downloadGstr1()} disabled={downloading} className="mt-4 rounded-[12px] border border-[#e4e6e3] p-4 text-left hover:border-[#121212] disabled:opacity-50">
          <p className="text-[15px] font-semibold">Download GSTR-1</p>
          <p className="mt-0.5 text-[13px] text-[#5f635e]">Lists every sale you recorded. Due by the 11th of next month.</p>
          <p className="mt-2 text-[14px] font-medium text-[#8a5a00]">{downloading ? "Checking" : "Check and download"}</p>
        </button>
        <p className="mt-4 text-[13px] text-[#7c817b]">Want a second pair of eyes? <Link href="/ca" className="text-[#8a5a00] underline">Send this month to your accountant</Link>.</p>
      </section>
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

function CopyRow({ label, tax, onCopy }: { label: string; tax: Tax; onCopy: (label: string, value: string) => void }) {
  const values = [tax.igst, tax.cgst, tax.sgst, tax.cess ?? 0].map((amount) => amount.toFixed(2));
  const text = values.join("\t");
  return (
    <tr className="border-t border-[#eceeeb]">
      <td className="py-2">{label}</td>
      {values.map((value, index) => <td key={index}>{value}</td>)}
      <td><button className="text-[13px] text-[#8a5a00] underline" onClick={() => void onCopy(label, text)}>Copy</button></td>
    </tr>
  );
}
