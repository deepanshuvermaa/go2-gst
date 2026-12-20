"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Button } from "@/components/ui";
import type { reconcileStatement } from "@/lib/gstr2b";
import { currentIndianMonth } from "@/lib/reporting-period";
import { PageIntro } from "@/components/page-intro";
import { imsWindow } from "@/lib/tax-rules";

type Report = ReturnType<typeof reconcileStatement>;
type Status = keyof Report["counts"];
type FollowUp = { id: string; supplierGstin: string; period: string; status: "DRAFT" | "SENT" | "RESOLVED"; message: string };
const statuses: Record<Status, { label: string; variant: "success" | "warning" | "error" | "primary" | "muted" }> = {
  matched: { label: "All good", variant: "success" },
  mismatch: { label: "Amounts differ", variant: "warning" },
  missing_in_books: { label: "No bill in Go2GST", variant: "error" },
  missing_in_2b: { label: "Supplier has not reported it", variant: "primary" },
  review: { label: "Check by hand", variant: "muted" },
};
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const tax = (row: Report["rows"][number]["books"][number]) => row.amounts.cgst + row.amounts.sgst + row.amounts.igst + row.amounts.cess;

function csvCell(value: string) {
  const text = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

function download(report: Report) {
  const lines = [["Supplier GSTIN", "Document", "Date", "Status", "Notes", "Estimated exposure (INR)"]];
  for (const row of report.rows) {
    if (row.status === "matched") continue;
    const document = row.books[0] ?? row.statement[0];
    lines.push([document.gstin, document.reference, document.date, statuses[row.status].label, row.reasons.join(". "), (row.estimatedExposure / 100).toFixed(2)]);
  }
  const url = URL.createObjectURL(new Blob([lines.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `gstr2b-differences-${report.period}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ReconciliationPage() {
  const [period, setPeriod] = useState(currentIndianMonth);
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");
  const [page, setPage] = useState(0);
  const [followUps, setFollowUps] = useState<FollowUp[]>();
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function refreshFollowUps(action?: { action: "prepare"; supplierGstin: string; period: string } | { action: "prepareTopSuppliers"; period: string } | { action: "markSent"; id: string }) {
    setFollowUpBusy(true);
    setError("");
    setNotice("");
    try {
      if (action) {
        const response = await fetch("/api/reconciliation/follow-ups", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not update the supplier follow-up");
        if (action.action === "prepareTopSuppliers") setNotice(`${result.followUps.length} supplier follow-ups are ready to review.`);
      }
      const response = await fetch("/api/reconciliation/follow-ups", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load supplier follow-ups");
      setFollowUps((await response.json()).followUps);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load supplier follow-ups");
    } finally {
      setFollowUpBusy(false);
    }
  }

  async function refresh(file?: File) {
    setBusy(true);
    setError("");
    try {
      const form = file ? new FormData() : undefined;
      if (file) form!.set("file", file);
      const path = file ? "/api/reconciliation" : `/api/reconciliation?period=${encodeURIComponent(period)}`;
      const res = await fetch(path, file ? { method: "POST", body: form } : { cache: "no-store" });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Could not reconcile the statement");
      setReport(result);
      setPeriod(result.period);
      setPage(0);
      setFilter("all");
      if (followUps) void refreshFollowUps();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not reconcile the statement");
    } finally {
      setBusy(false);
    }
  }

  const rows = report?.rows.filter((row) => filter === "all" || row.status === filter) ?? [];
  const pageSize = 30;
  const ims = imsWindow();
  return (
    <main className="space-y-5">
      <PageIntro
        id="reconciliation"
        title="Find missing credit"
        summary="You can only claim back the GST on a bill if your supplier has also reported it to the government. Upload the monthly statement from the GST portal (called GSTR-2B) and we show which bills are safe, which suppliers have not reported, and how much money is at stake."
        steps={[
          "Log in to gst.gov.in and open Returns, then Returns Dashboard.",
          "Pick the month, open GSTR-2B, and press Download as JSON.",
          "Upload that file here.",
          "For any supplier who has not reported a bill, press Prepare message and send it to them on WhatsApp or email.",
        ]}
        question="What should I do if my supplier has not reported my bill in GSTR-2B?"
      />
      <p className={`rounded-[12px] px-4 py-3 text-sm ${ims.urgent ? "bg-[#fff1e8] text-[#9a3412]" : "bg-[#fff6df] text-[#5f635e]"}`}>
        IMS window: {ims.daysLeft === 0 ? "closes today" : `${ims.daysLeft} days left`} to accept or reject supplier bills before GSTR-2B locks on the 14th.
      </p>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4">
        <label className="grid gap-1 text-sm font-medium">Which month?
          <input className="rounded-md border border-slate-300 px-3 py-2" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} />
        </label>
        <Button variant="secondary" disabled={busy || !period} onClick={() => refresh()}>Open last result</Button>
        <Button variant="secondary" disabled={followUpBusy} onClick={() => refreshFollowUps()}>Messages to suppliers</Button>
        <label className={`rounded-md bg-[#F6B02A] px-4 py-2.5 text-sm text-[#121212] ${busy ? "opacity-50" : "cursor-pointer"}`}>
          {busy ? "Checking your bills" : "Upload GSTR-2B file"}
          <input type="file" accept=".json,application/json" disabled={busy} className="sr-only" onChange={(event) => {
            const file = event.target.files?.[0];
            event.currentTarget.value = "";
            if (file) void refresh(file);
          }} />
        </label>
      </div>
      {error && <p role="alert" className="rounded-[12px] bg-[#fff1e8] px-4 py-3 text-sm text-[#9a3412]">{error}. If it mentions your GST number, check it in <Link className="underline" href="/settings">Settings</Link>.</p>}
      {!report && !busy && (
        <section className="rounded-[16px] border border-dashed border-[#c9ccc8] bg-white p-6 text-center">
          <p className="text-[16px] font-semibold">No statement uploaded for this month yet</p>
          <p className="mx-auto mt-1 max-w-[460px] text-[14px] text-[#5f635e]">Download GSTR-2B from the GST portal as a JSON file and upload it above. It takes about two minutes, and it is the easiest way to stop losing money on bills your suppliers forgot to report.</p>
        </section>
      )}
      {followUps && (
        <section className="space-y-3 rounded-xl border border-slate-200 p-4">
          <h2 className="font-semibold">Messages to suppliers</h2>
          <p className="text-sm text-slate-600">Copy a message, send it to your supplier on WhatsApp or email, then mark it as sent. When you upload next month, we check again whether they reported the bill.</p>
          {notice && <p role="status" className="text-sm text-slate-700">{notice}</p>}
          {followUps.length === 0 && <p className="text-sm">No messages yet. Press Prepare message next to a supplier below.</p>}
          {followUps.map((item) => (
            <details key={item.id} className="rounded-lg border border-slate-200 px-3 py-2">
              <summary className="cursor-pointer text-sm">{item.supplierGstin} · {item.period} · {item.status.toLowerCase()}</summary>
              <textarea aria-label="Supplier follow-up message" readOnly value={item.message} rows={6} className="mt-2 w-full rounded border border-slate-200 p-2 text-sm" />
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => {
                  void navigator.clipboard.writeText(item.message).then(() => setNotice("Message copied.")).catch(() => setNotice("Select the message to copy it."));
                }}>Copy message</Button>
                <a className="rounded-md border border-slate-300 px-3 py-2 text-sm" href={`https://wa.me/?text=${encodeURIComponent(item.message)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
                {item.status === "DRAFT" && <Button variant="secondary" disabled={followUpBusy} onClick={() => refreshFollowUps({ action: "markSent", id: item.id })}>Mark as sent</Button>}
              </div>
            </details>
          ))}
        </section>
      )}
      {report && (
        <>
          <section className="grid gap-4 rounded-xl bg-[#fff6df] p-5 sm:grid-cols-[1fr_2fr]">
            <div>
              <h2 className="text-sm font-medium">Credit you could lose</h2>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{report.excluded.length ? "Needs a check" : money.format(report.estimatedExposure / 100)}</p>
              <p className="mt-1 text-xs text-slate-600">{report.period} · {report.gstin}</p>
            </div>
            <p className="self-center text-sm text-slate-700">
              This is the GST on bills that do not match what your suppliers reported. Fix these before you file to claim the full amount.
              {report.excluded.length > 0 && ` We could not total it because the statement has sections this check does not cover: ${report.excluded.join(", ")}.`}
              {report.incompleteBooks > 0 && ` ${report.incompleteBooks} of your bills are missing the supplier GST number or invoice number, so they could not be matched.`}
            </p>
          </section>
          {report.vendors.length > 0 && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Suppliers to contact</h2>
                {report.vendors.length > 1 && <Button variant="secondary" disabled={followUpBusy} onClick={() => refreshFollowUps({ action: "prepareTopSuppliers", period: report.period })}>Prepare messages for {Math.min(report.vendors.length, 10)} suppliers</Button>}
              </div>
              <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                {report.vendors.slice(0, 10).map((vendor) => (
                  <li key={vendor.gstin} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span>{vendor.vendor || vendor.gstin}<span className="ml-2 text-xs text-slate-500">{vendor.gstin}</span></span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="tabular-nums">{money.format(vendor.estimatedExposure / 100)} · {vendor.documents} bills</span>
                      <Button variant="secondary" disabled={followUpBusy} onClick={() => refreshFollowUps({
                        action: "prepare", supplierGstin: vendor.gstin, period: report.period,
                      })}>Prepare message</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="flex flex-wrap justify-between gap-3">
            <div className="flex flex-wrap gap-2" aria-label="Filter reconciliation results">
              <Button variant="secondary" aria-pressed={filter === "all"} onClick={() => { setFilter("all"); setPage(0); }}>All {report.rows.length}</Button>
              {Object.entries(statuses).map(([key, status]) => (
                <Button key={key} variant="secondary" aria-pressed={filter === key} onClick={() => { setFilter(key as Status); setPage(0); }}>
                  {status.label} {report.counts[key as Status]}
                </Button>
              ))}
            </div>
            <Button variant="secondary" onClick={() => download(report)}>Download the list</Button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[660px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-700"><tr><th className="p-3">Supplier</th><th className="p-3">Bill</th><th className="p-3 text-right">GST on your bill</th><th className="p-3 text-right">GST supplier reported</th><th className="p-3">What it means</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {rows.slice(page * pageSize, (page + 1) * pageSize).map((row) => {
                  const book = row.books[0];
                  const portal = row.statement[0];
                  const document = book ?? portal;
                  return (
                    <tr key={JSON.stringify([document.gstin, document.reference, document.date, document.kind])}>
                      <td className="p-3">{document.gstin}</td>
                      <td className="p-3">{document.reference}<div className="text-xs text-slate-500">{document.date} · {document.kind}</div></td>
                      <td className="p-3 text-right tabular-nums">{book ? money.format(tax(book) / 100) : "—"}</td>
                      <td className="p-3 text-right tabular-nums">{portal ? money.format(tax(portal) / 100) : "—"}</td>
                      <td className="p-3"><Badge variant={statuses[row.status].variant}>{statuses[row.status].label}</Badge>
                        {row.reasons.length > 0 && <div className="mt-1 text-xs text-slate-500">{row.reasons.join(". ")}</div>}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-600">No bills in this group.</td></tr>}
              </tbody>
            </table>
          </div>
          {rows.length > pageSize && (
            <div className="flex items-center justify-between gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="text-sm">{page + 1} of {Math.ceil(rows.length / pageSize)}</span>
              <Button variant="secondary" disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
