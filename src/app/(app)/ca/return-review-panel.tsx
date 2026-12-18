"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

type Review = {
  id: string;
  userId: string;
  gstin: string;
  reviewerName: string;
  reviewerOrganizationId: string | null;
  submittedAt: string;
  decidedAt: string | null;
  decision: "APPROVED" | "CHANGES_REQUESTED" | null;
  reason: string | null;
};
type Parties = { role: "CLIENT"; accountants: { id: string; name: string }[] }
  | { role: "CA"; clients: { id: string; name: string | null; phone: string }[] };

const timestamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function reviewStatus(review: Review) {
  if (review.decision === "APPROVED") return "Approved copy";
  if (review.decision === "CHANGES_REQUESTED") return "Changes requested";
  return review.reviewerOrganizationId ? "Awaiting review" : "Withdrawn";
}

export function ReturnReviewPanel({ month, parties }: { month: string; parties: Parties }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewerId, setReviewerId] = useState("");
  const [selected, setSelected] = useState<string>();
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!month) return;
    const controller = new AbortController();
    async function load() {
      try {
        const query = new URLSearchParams({ period: month });
        const res = await fetch(`/api/return-reviews?${query}`, { signal: controller.signal, cache: "no-store" });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error ?? "Could not load return reviews");
        if (controller.signal.aborted) return;
        setReviews(result.reviews);
        setLoaded(true);
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Could not load return reviews");
      }
    }
    void load();
    return () => controller.abort();
  }, [month, reload]);

  async function save(data: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/return-reviews", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "Could not update the review");
      setSelected(undefined);
      setReason("");
      setChecked(false);
      setReload((current) => current + 1);
      setMessage(data.action === "submit" ? "Draft submitted for review." : "Decision recorded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update the review.");
    } finally {
      setBusy(false);
    }
  }

  if (!month) return null;
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 p-4" aria-labelledby="return-review-heading">
      <h2 id="return-review-heading" className="text-lg font-semibold">GST return review</h2>
      {parties.role === "CLIENT" && parties.accountants.length > 0 && (
        <>
        <p className="text-sm text-slate-600">Submitting shares the month’s GSTR-1 sales draft and GSTR-3B tax and credit summary with the accountant you select.</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          void save({ action: "submit", organizationId: reviewerId, period: month });
        }}>
          <label className="grid gap-1 text-sm">
            Accountant
            <select className="rounded-md border border-slate-300 px-3 py-2" value={reviewerId} onChange={(event) => setReviewerId(event.target.value)} required>
              <option value="">Select an accountant</option>
              {parties.accountants.map((accountant) => <option key={accountant.id} value={accountant.id}>{accountant.name}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={busy || !reviewerId}>Submit monthly draft</Button>
        </form>
        </>
      )}
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
      {loaded && reviews.length === 0 && <p className="text-sm text-slate-600">No drafts submitted for this month.</p>}
      {reviews.map((review) => {
        const client = parties.role === "CA" ? parties.clients.find(({ id }) => id === review.userId) : undefined;
        return (
          <article key={review.id} className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
            <p className="font-semibold">{parties.role === "CA" ? client?.name || client?.phone || "Client" : review.reviewerName} · {review.gstin}</p>
            <p>{reviewStatus(review)} · {timestamp.format(new Date(review.decidedAt || review.submittedAt))}</p>
            {review.reason && <p className="whitespace-pre-wrap">{review.reason}</p>}
            <a className="underline" href={`/api/return-reviews?id=${encodeURIComponent(review.id)}`}>Download {review.decision === "APPROVED" ? "approved copy" : "submitted draft"}</a>
            {review.decision === "APPROVED" && (
              <div className="flex flex-wrap gap-3">
                <a className="underline" href={`/api/return-reviews?id=${encodeURIComponent(review.id)}&form=gstr1`}>GSTR-1 JSON</a>
                <a className="underline" href={`/api/return-reviews?id=${encodeURIComponent(review.id)}&form=gstr3b`}>GSTR-3B worksheet</a>
              </div>
            )}
            {parties.role === "CA" && !review.decision && (
              selected === review.id ? (
                <div className="grid gap-2 border-t border-slate-200 pt-3">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
                    I reviewed the submitted GSTR-1 and GSTR-3B draft.
                  </label>
                  <label className="grid gap-1">
                    Reason for requesting changes
                    <textarea className="rounded-md border border-slate-300 p-2" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy || !checked} onClick={() => save({ action: "decide", id: review.id, decision: "APPROVED" })}>Approve submitted copy</Button>
                    <Button variant="secondary" disabled={busy || !reason.trim()} onClick={() => save({ action: "decide", id: review.id, decision: "CHANGES_REQUESTED", reason })}>Request changes</Button>
                  </div>
                </div>
              ) : <Button variant="secondary" className="ml-3" disabled={busy} onClick={() => { setSelected(review.id); setReason(""); setChecked(false); }}>Record decision</Button>
            )}
          </article>
        );
      })}
    </section>
  );
}
