import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getBillingSummary, TRIAL_DAYS } from "@/lib/entitlements";
import { db } from "@/lib/db";
import { newCheckoutConfig } from "@/lib/sales";
import { includedRequests, plans } from "@/lib/pricing";
import { getInvoiceContext } from "@/lib/billing-invoices";
import { CheckoutConflictError, CheckoutUnavailableError, getBillingSubscription, startCheckout } from "@/lib/subscriptions";
import { reportOperationalError } from "@/lib/operational-errors";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const config = newCheckoutConfig();
  const [summary, subscription, offer] = await Promise.all([
    getBillingSummary(auth.user.id),
    getBillingSubscription(auth.user.id),
    config && getInvoiceContext(auth.user.organization) ? db.plan.findUnique({ where: { id: "pro" }, select: { monthlyPricePaise: true } }) : null,
  ]);
  const start = auth.user.trialStartedAt;
  const trialEndsAt = start ? new Date(start.getTime() + TRIAL_DAYS * 86_400_000) : null;
  const invoices = await db.billingInvoice.findMany({
    where: { userId: auth.user.id }, orderBy: { issuedAt: "desc" }, take: 36,
    select: { paymentId: true, number: true, issuedAt: true, totalPaise: true },
  });
  return NextResponse.json({
    ...summary, subscription, offer, checkoutEnabled: !!config, invoices,
    trial: { available: !start && !subscription, days: TRIAL_DAYS, endsAt: trialEndsAt,
      captures: plans.trial.captures, requests: includedRequests("trial") },
  }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  try {
    return NextResponse.json(await startCheckout(auth.user.id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof CheckoutConflictError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof CheckoutUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 });
    await reportOperationalError("billing_checkout_failed", { route: "/api/billing", method: "POST" });
    return NextResponse.json({ error: "Checkout could not be started" }, { status: 502 });
  }
}
