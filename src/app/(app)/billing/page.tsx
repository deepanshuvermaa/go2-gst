"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";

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
  subscription: { status: "PENDING" | "ACTIVE" | "PAST_DUE" | "ENDED"; paidThrough: string | null } | null;
  trial: { available: boolean; days: number; endsAt: string | null };
  invoices: { paymentId: string; number: string; issuedAt: string; totalPaise: number }[];
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

function usage(used: number, limit: number | null) {
  return limit === null ? `${used.toLocaleString("en-IN")} used` : `${used} of ${limit} used`;
}

export default function BillingPage() {
  const [billing, setBilling] = useState<Billing>();
  const [error, setError] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [trialBusy, setTrialBusy] = useState(false);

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

  const trialActive = !!billing?.trial.endsAt && new Date(billing.trial.endsAt) > new Date() && !billing.subscription;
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
          <p className="text-sm text-slate-600">Each shared attempt counts. Personal AI requests don’t use this allowance. <a href="/settings#ai-key" className="underline">Manage your AI key</a></p>
          {billing.trial.available && (
            <div className="space-y-2">
              <p className="text-sm">Try Pro for {billing.trial.days} days. No card is required.</p>
              <Button loading={trialBusy} onClick={trial}>Start free trial</Button>
            </div>
          )}
          {trialActive && billing.trial.endsAt && <p className="text-sm">Trial ends {dates.format(new Date(billing.trial.endsAt))}.</p>}
          {billing.subscription?.status === "PAST_DUE" && <p role="status">The subscription renewal payment is pending. Review the payment through Razorpay.</p>}
          {!billing.checkoutEnabled && (billing.id === "free" || trialActive) && (
            <p className="text-sm text-slate-600">Card checkout is not switched on yet. You can keep using the free plan or trial. Contact support if you want to pay.</p>
          )}
          {billing.checkoutEnabled && !billing.offer && (
            <p className="text-sm text-slate-600">Checkout needs your business address in Settings, and the seller tax details on our side.</p>
          )}
          {billing.offer && billing.checkoutEnabled && (billing.id === "free" || trialActive) && billing.subscription?.status !== "PAST_DUE" && (
            <div className="space-y-2">
              <p className="text-sm">
                Pro costs {money.format(billing.offer.monthlyPricePaise / 100)} per month, GST included, for up to 12 billing cycles.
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
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
