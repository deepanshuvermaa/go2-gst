"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";
import { plans } from "@/lib/pricing";

type Billing = {
  id: string;
  name: string;
  periodStart: string;
  captureLimit: number | null;
  captureUsed: number;
  aiRequestLimit: number | null;
  aiRequestsUsed: number;
  checkoutEnabled: boolean;
  offer: { monthlyPricePaise: number } | null;
  subscription: {
    status: "PENDING" | "ACTIVE" | "PAST_DUE" | "ENDED";
    paidThrough: string | null;
    cancellation: "scheduled" | "unconfirmed" | null;
    cancellationKey: string | null;
  } | null;
  trial: { available: boolean; days: number; endsAt: string | null; captures: number; requests: number };
  invoices: { paymentId: string; number: string; issuedAt: string; totalPaise: number }[];
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const accessDates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function usage(used: number, limit: number | null) {
  return limit === null ? `${used.toLocaleString("en-IN")} used` : `${used} of ${limit} used`;
}

function RefundStatus({ paymentId }: { paymentId: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function refresh() {
    setBusy(true);
    setResult("");
    try {
      const response = await fetch(`/api/billing/invoices/${encodeURIComponent(paymentId)}?refunds=1`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const { refunds }: { refunds: { amountPaise: number; status: string }[] } = await response.json();
      setResult(refunds.length ? refunds.map(r => `${money.format(r.amountPaise / 100)} ${r.status}`).join(", ")
        : "No refund recorded by Razorpay yet.");
    } catch {
      setResult("Could not check this payment. Try again or contact support.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="basis-full">
      <button type="button" className="underline" onClick={refresh} disabled={busy}>{busy ? "Checking…" : "Check refund status"}</button>
      <span role="status" className="ml-2 text-slate-600">{result}</span>
    </div>
  );
}

export default function BillingPage() {
  const [billing, setBilling] = useState<Billing>();
  const [error, setError] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [trialBusy, setTrialBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/billing", { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("Could not load your billing details");
      setBilling(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load your billing details."); });
    return () => controller.abort();
  }, []);

  async function checkout() {
    setError("");
    setCheckoutBusy(true);
    try {
      const response = await fetch("/api/billing", { method: "POST" });
      const result = await response.json();
      if (!response.ok || typeof result.checkoutUrl !== "string") throw new Error(result.error ?? "Checkout is unavailable");
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Checkout is unavailable.");
      setCheckoutBusy(false);
    }
  }

  async function trial() {
    setError("");
    setTrialBusy(true);
    try {
      const response = await fetch("/api/billing/trial", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start the trial");
      const refreshed = await fetch("/api/billing", { cache: "no-store" });
      if (!refreshed.ok) throw new Error("Could not refresh your billing details");
      setBilling(await refreshed.json());
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not start the trial.");
    } finally {
      setTrialBusy(false);
    }
  }

  const subscription = billing?.subscription;
  const paidUntil = subscription?.paidThrough ? new Date(subscription.paidThrough) : null;
  const trialActive = !!billing?.trial.endsAt && new Date(billing.trial.endsAt) > new Date() && (!paidUntil || paidUntil <= new Date());
  const canCheckout = (billing?.id === "free" || trialActive) && (!subscription || subscription.status === "PENDING" || subscription.status === "ENDED");

  async function cancelRenewal() {
    if (!billing || !subscription?.cancellationKey || cancelBusy) return;
    setError("");
    setCancelBusy(true);
    try {
      const response = await fetch("/api/billing/cancel", {
        method: "POST", headers: { "X-Go2GST-Cancel-At-Cycle-End": subscription.cancellationKey },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Cancellation could not be confirmed.");
      setBilling({ ...billing, subscription: result.subscription });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Refresh Billing to check whether cancellation was confirmed.");
    } finally {
      setConfirmCancel(false);
      setCancelBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-2xl space-y-6">
      <PageIntro
        id="billing"
        title="Your plan"
        summary="How many bills you can scan this month, and what each plan costs. The free plan is enough to try everything."
      />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!billing && !error && <p role="status">Loading billing details…</p>}
      {billing && (
        <section className="space-y-4 rounded-xl border border-slate-200 p-5">
          <h2 className="text-lg font-semibold">{billing.name} plan</h2>
          <p className="text-sm text-slate-600">Usage since {billing.periodStart}. Monthly counters reset on the first day in India.</p>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt>Bill scans this month</dt><dd>{usage(billing.captureUsed, billing.captureLimit)}</dd></div>
            <div><dt>Shared AI requests</dt><dd>{usage(billing.aiRequestsUsed, billing.aiRequestLimit)}</dd></div>
          </dl>
          <p className="text-sm text-slate-600">A clear bill can be saved with no AI request. Other scans usually use one request. Chat, failed attempts and backup calls count too. Personal AI requests don’t use this allowance. <a href="/settings#ai-key" className="underline">Manage your AI key</a></p>
          {billing.trial.available && (
            <div className="space-y-2">
              <p className="text-sm">Try higher limits for {billing.trial.days} days: {billing.trial.captures} captures and {billing.trial.requests} shared AI requests per month. Usage already counted this month carries over. No card or automatic payment.</p>
              <Button loading={trialBusy} onClick={trial}>Start free trial</Button>
            </div>
          )}
          {trialActive && billing.trial.endsAt && <p className="text-sm">Trial ends {dates.format(new Date(billing.trial.endsAt))}.</p>}
          {subscription && subscription.status !== "PENDING" && (
            <div className="space-y-2 border-t border-slate-200 pt-4 text-sm">
              <h3 className="font-semibold">Pro subscription</h3>
              {paidUntil && paidUntil > new Date() && <p>Your paid access continues until {accessDates.format(paidUntil)} IST.</p>}
              {subscription.status === "ENDED" && <p role="status">This subscription has ended and won’t renew.</p>}
              {subscription.cancellation === "scheduled" && <p role="status">Renewal stopped. Razorpay will close your subscription at the end of this billing cycle.</p>}
              {subscription.cancellation === "unconfirmed" && <p role="status">Cancellation isn’t confirmed yet. Refresh Billing to check, or <Link className="underline" href="/support">contact support</Link> before your next payment.</p>}
              {subscription.status === "PAST_DUE" && <p role="status">Your renewal payment is pending. Review the payment through Razorpay.</p>}
              {!subscription.cancellation && !subscription.cancellationKey && subscription.status !== "ENDED" && (
                <p><Link className="underline" href="/support">Contact support</Link> to stop renewal.</p>
              )}
              {subscription.cancellationKey && (confirmCancel ? (
                <div className="space-y-2">
                  <p>Stop renewal at the end of this billing cycle? This can’t be undone and won’t issue a refund.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" loading={cancelBusy} onClick={cancelRenewal}>Confirm cancellation</Button>
                    <Button variant="ghost" disabled={cancelBusy} onClick={() => setConfirmCancel(false)}>Keep subscription</Button>
                  </div>
                </div>
              ) : <Button variant="secondary" onClick={() => setConfirmCancel(true)}>Cancel renewal</Button>)}
            </div>
          )}
          {!billing.checkoutEnabled && canCheckout && (
            <p className="text-sm text-slate-600">Card checkout is not switched on yet. You can keep using the free plan or trial. Contact support if you want to pay.</p>
          )}
          {billing.checkoutEnabled && !billing.offer && canCheckout && (
            <p className="text-sm text-slate-600">Checkout needs your business address in Settings, and the seller tax details on our side.</p>
          )}
          {billing.offer && billing.checkoutEnabled && canCheckout && (
            <div className="space-y-2">
              <p className="text-sm">
                Pro costs {money.format(billing.offer.monthlyPricePaise / 100)} per month, GST included, for up to 12 billing cycles.
                {" "}Monthly limits rise to {plans.pro.captures} captures and {plans.pro.requests} shared AI requests. This month’s usage carries over.
                {" "}Razorpay handles subscription notifications.
              </p>
              <Button loading={checkoutBusy} onClick={checkout}>
                {billing.subscription?.status === "PENDING" ? "Continue checkout" : "Start Pro checkout"}
              </Button>
            </div>
          )}
          {billing.invoices.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="font-semibold">Subscription invoices</h3>
              <ul className="space-y-2 text-sm">
                {billing.invoices.map((invoice) => (
                  <li key={invoice.paymentId} className="flex flex-wrap justify-between gap-2">
                    <a className="underline" href={`/api/billing/invoices/${encodeURIComponent(invoice.paymentId)}`} download>{invoice.number}</a>
                    <span>{dates.format(new Date(invoice.issuedAt))} · {money.format(invoice.totalPaise / 100)}</span>
                    <RefundStatus paymentId={invoice.paymentId} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-sm text-slate-600">
            To request a refund, <Link className="underline" href="/support">contact support</Link> with your invoice number or Razorpay payment ID. Never share your card details or OTP.
          </p>
        </section>
      )}
    </main>
  );
}
