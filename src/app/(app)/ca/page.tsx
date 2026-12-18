"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Input } from "@/components/ui";
import { currentIndianMonth } from "@/lib/reporting-period";
import { ReturnReviewPanel } from "./return-review-panel";
import { PageIntro } from "@/components/page-intro";

type Invitation = { organization: { id: string; name: string }; expiresAt: string; acceptedAt: string | null };
type Client = { id: string; name: string | null; phone: string; billCount?: number; hasStatement?: boolean };
type Workspace = { role: "CLIENT"; invitations: Invitation[] } | { role: "CA"; hasOrganization: boolean; clients: Client[] };
type Summary = {
  clientId: string; billCount: number; saleCount?: number; totalExpenses: number; totalSales?: number; totalGST: number; itcEligible: number;
  sales?: { invoiceNumber: string | null; buyerName: string | null; grandTotal: string }[];
  reconciliation: { status: "review" } | {
    status: "saved"; counts: { missing_in_2b: number; missing_in_books: number; mismatch: number; review: number };
    estimatedExposure: number | null; incompleteBooks: number;
  } | null;
};

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function ReconciliationStatus({ report }: { report: Summary["reconciliation"] }) {
  if (report?.status !== "saved") {
    return <p>{report?.status === "review" ? "2B report needs review" : "No 2B statement for this month"}</p>;
  }
  return (
    <p>
      2B · {report.counts.missing_in_2b} missing in 2B · {report.counts.missing_in_books} missing in books · {report.counts.mismatch} differ
      {report.counts.review > 0 && ` · ${report.counts.review} require review`}
      {report.incompleteBooks > 0 && ` · ${report.incompleteBooks} incomplete purchase records`}
      {report.estimatedExposure !== null && ` · ${currency.format(report.estimatedExposure / 100)} estimated exposure`}
    </p>
  );
}

export default function CAPage() {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [month, setMonth] = useState(currentIndianMonth);
  const [phone, setPhone] = useState("");
  const [summary, setSummary] = useState<Summary>();
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [bulkResults, setBulkResults] = useState<Record<string, Summary["reconciliation"]>>({});
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const accountants = workspace?.role === "CLIENT" ? workspace.invitations.filter((invite) => invite.acceptedAt).map((invite) => invite.organization) : [];

  const load = useCallback(async (period: string, signal?: AbortSignal) => {
    const query = period ? `?${new URLSearchParams({ period })}` : "";
    const res = await fetch(`/api/ca${query}`, { cache: "no-store", signal });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error ?? "Could not load accountant access");
    if (!signal?.aborted) setWorkspace(result);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(month, controller.signal).catch(() => {
      if (!controller.signal.aborted) setFeedback("Could not load accountant access.");
    });
    return () => controller.abort();
  }, [load, month]);

  async function submit(data: Record<string, unknown>) {
    setPending(true);
    setFeedback("");
    try {
      const res = await fetch("/api/ca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Could not complete the request");
      if (data.action === "clientSummary") {
        setSummary(result);
        return;
      }
      if (data.action === "bulkReconciliation") {
        setBulkResults(Object.fromEntries(result.results.map(({ clientId, reconciliation }: { clientId: string; reconciliation: Summary["reconciliation"] }) => [clientId, reconciliation])));
        setFeedback(`Reconciled ${result.results.length} selected clients for ${month}.`);
        return;
      }
      await load(month);
      if (data.action === "invite") {
        const url = new URL("/ca", window.location.origin);
        setInviteMessage(`I've invited you to share your purchase records with my firm on Go2GST. Sign in with your invited phone number and review the invitation here. ${url.href}`);
        setFeedback("Invitation created.");
        setPhone("");
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not complete the request.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageIntro
        id="ca"
        title="Work with an accountant"
        summary="Go2GST lets you file on your own. If you want someone to check your work, invite your accountant here. They see only what you share and approve your return before you file."
        question="Do I need an accountant to file GST returns?"
      />
      {feedback && <p role="status" className="text-sm text-slate-700">{feedback}</p>}
      {!workspace && !feedback && <p role="status">Loading…</p>}
      {workspace && (workspace.role === "CLIENT" || workspace.hasOrganization) && (
        <Input label="Reporting month" type="month" value={month} disabled={pending} onChange={(event) => {
          setMonth(event.target.value);
          setSummary(undefined);
          setBulkResults({});
          setFeedback("");
          if (workspace.role === "CA") setWorkspace({ ...workspace, clients: workspace.clients.map(({ id, name, phone }) => ({ id, name, phone })) });
        }} />
      )}
      {workspace?.role === "CLIENT" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="font-semibold">I am a chartered accountant</p>
            <p className="mt-1 text-sm text-slate-600">Turn this login into a practice account so you can invite clients and review their drafts.</p>
            <Button className="mt-3" disabled={pending} onClick={() => submit({ action: "becomeAccountant" })}>Set up my CA account</Button>
          </div>
          {workspace.invitations.length === 0 && <p>No invitations or active accountant access.</p>}
          {workspace.invitations.map(({ organization, acceptedAt, expiresAt }) => (
            <div key={organization.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div>
                <p className="font-semibold">{organization.name}</p>
                <p className="text-sm text-slate-600">{acceptedAt ? "Can view your bills, sales and return drafts" : `Can view your bills, sales and return drafts if accepted. Expires ${new Date(expiresAt).toLocaleDateString("en-IN")}.`}</p>
              </div>
              <Button disabled={pending} onClick={() => submit({ action: acceptedAt ? "revoke" : "accept", organizationId: organization.id })}>
                {acceptedAt ? "Revoke access" : "Accept invitation"}
              </Button>
            </div>
          ))}
        </div>
      )}
      {workspace?.role === "CA" && (
        workspace.hasOrganization ? (
          <>
            <form onSubmit={(event) => { event.preventDefault(); void submit({ action: "invite", phone }); }} className="flex flex-wrap items-end gap-3">
              <Input label="Client phone number" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required />
              <Button type="submit" disabled={pending}>Create invitation</Button>
            </form>
            {inviteMessage && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <Button variant="secondary" onClick={() => {
                  void navigator.clipboard.writeText(inviteMessage).then(() => setFeedback("Invitation copied.")).catch(() => setFeedback(inviteMessage));
                }}>Copy invitation</Button>
                <a href={`https://wa.me/?text=${encodeURIComponent(inviteMessage)}`} target="_blank" rel="noopener noreferrer" className="underline">Share on WhatsApp</a>
              </div>
            )}
            {workspace.clients.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={pending || !month || !selectedClients.length} onClick={() => {
                  setBulkResults({});
                  void submit({ action: "bulkReconciliation", period: month, clientIds: selectedClients });
                }}>Reconcile selected clients</Button>
                <span className="text-sm text-slate-600">{selectedClients.length} of 10 selected</span>
              </div>
            )}
            {workspace.clients.length === 0 && <p>No clients have accepted an invitation.</p>}
            {workspace.clients.map((client) => (
              <div key={client.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label className="flex items-center gap-2 font-semibold">
                      <input type="checkbox" checked={selectedClients.includes(client.id)} disabled={pending || (selectedClients.length >= 10 && !selectedClients.includes(client.id))} onChange={(event) => {
                        const checked = event.target.checked;
                        setSelectedClients((ids) => checked ? [...ids, client.id] : ids.filter((id) => id !== client.id));
                      }} />
                      {client.name || client.phone}
                    </label>
                    {client.billCount !== undefined && (
                      <p className="text-sm text-slate-600">{client.billCount} purchase records · {client.hasStatement ? "2B statement uploaded" : "2B statement missing"}</p>
                    )}
                  </div>
                  <Button disabled={pending || !month} onClick={() => {
                    const [year, monthNumber] = month.split("-").map(Number);
                    setSummary(undefined);
                    void submit({ action: "clientSummary", clientId: client.id, year, month: monthNumber });
                  }}>View purchases</Button>
                </div>
                {summary?.clientId === client.id && (
                  <>
                  <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div><dt>Bills</dt><dd>{summary.billCount}</dd></div>
                    <div><dt>Purchase total</dt><dd>{currency.format(summary.totalExpenses)}</dd></div>
                    <div><dt>Sales</dt><dd>{summary.saleCount ?? 0} · {currency.format(summary.totalSales ?? 0)}</dd></div>
                    <div><dt>Estimated eligible ITC</dt><dd>{currency.format(summary.itcEligible)}</dd></div>
                  </dl>
                  {summary.sales && summary.sales.length > 0 && (
                    <ul className="divide-y divide-slate-100 text-sm">
                      {summary.sales.map((row, index) => (
                        <li key={`sale-${index}`} className="flex justify-between gap-3 py-1.5">
                          <span>Sale · {row.buyerName || "Customer"} · {row.invoiceNumber || "No number"}</span>
                          <span>{currency.format(Number(row.grandTotal || 0))}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {"transactions" in summary && Array.isArray((summary as Summary & { transactions?: { invoiceNumber: string | null; sellerName: string | null; grandTotal: string }[] }).transactions) && (
                    <ul className="divide-y divide-slate-100 text-sm">
                      {((summary as Summary & { transactions: { invoiceNumber: string | null; sellerName: string | null; grandTotal: string; invoiceDate: string | null }[] }).transactions).map((row, index) => (
                        <li key={index} className="flex justify-between gap-3 py-1.5">
                          <span>{row.sellerName || "Supplier"} · {row.invoiceNumber || "No number"}</span>
                          <span>{currency.format(Number(row.grandTotal || 0))}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  </>
                )}
                {(summary?.clientId === client.id || Object.hasOwn(bulkResults, client.id)) && (
                  <div className="rounded-lg bg-slate-50 p-3 text-sm">
                    <ReconciliationStatus report={summary?.clientId === client.id ? summary.reconciliation : bulkResults[client.id]} />
                  </div>
                )}
              </div>
            ))}
          </>
        ) : <p>Create your business profile in <Link className="underline" href="/settings">Settings</Link> to invite clients.</p>
      )}
      {workspace?.role === "CLIENT" && <ReturnReviewPanel key={`${month}:${accountants.map(({ id }) => id).join(",")}`} month={month} parties={{ role: "CLIENT", accountants }} />}
      {workspace?.role === "CA" && workspace.hasOrganization && <ReturnReviewPanel key={month} month={month} parties={{ role: "CA", clients: workspace.clients }} />}
    </div>
  );
}
