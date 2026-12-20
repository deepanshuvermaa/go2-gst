import { randomUUID } from "node:crypto";
import { db } from "./db";
import { getInvoiceContext, issueBillingInvoice } from "./billing-invoices";
import { cancelAtCycleEnd, createHostedCheckout, getCheckoutConfig, RazorpayRequestRejected, verifyMonthlyPlan } from "./razorpay";
import { hashToken } from "./service-auth";
import { newCheckoutConfig } from "./sales";
import { plans } from "./pricing";

export class CheckoutUnavailableError extends Error {}
export class CheckoutConflictError extends Error {}
export class BillingEventError extends Error {}

export async function startCheckout(userId: string) {
  const config = newCheckoutConfig();
  if (!config) throw new CheckoutUnavailableError("Checkout is unavailable");
  const now = new Date();
  const buyer = await db.organization.findUnique({ where: { ownerId: userId } });
  const invoiceContext = getInvoiceContext(buyer);
  if (!invoiceContext) throw new CheckoutUnavailableError("Add your business address in Settings before paying. Checkout also needs the seller tax details on our side.");

  await db.$transaction(async (tx) => {
    const [account] = await tx.$queryRaw<{ deletionRequestedAt: Date | null }[]>`
      SELECT "deletionRequestedAt" FROM "User" WHERE id = ${userId} FOR UPDATE
    `;
    if (!account || account.deletionRequestedAt) throw new CheckoutConflictError("Checkout is unavailable for this account");
    const plan = await tx.plan.findUnique({ where: { id: "pro" } });
    if (!plan || plan.monthlyPricePaise !== plans.pro.monthlyPricePaise ||
        plan.captureLimit !== plans.pro.captures || plan.aiRequestLimit !== plans.pro.requests) {
      throw new CheckoutUnavailableError("Checkout is paused while plan details are updated.");
    }
    await tx.subscription.createMany({ data: [{ userId, planId: "pro" }], skipDuplicates: true });
  });
  const existing = await db.subscription.findUniqueOrThrow({
    where: { userId },
  });
  if (existing.status === "PENDING" && existing.checkoutUrl && existing.checkoutExpiresAt && existing.checkoutExpiresAt > now) {
    if (existing.planId !== "pro" || existing.providerPlanId !== config.planId) {
      throw new CheckoutConflictError("A previous checkout is pending. Contact support before paying.");
    }
    return { checkoutUrl: existing.checkoutUrl };
  }
  if (existing.status !== "PENDING" && existing.status !== "ENDED") {
    throw new CheckoutConflictError("Manage your existing subscription before starting another");
  }

  const attemptId = randomUUID();
  const expiresAt = new Date(now.getTime() + 30 * 60_000);
  const { count } = await db.subscription.updateMany({
    where: {
      userId,
      OR: [
        { status: "PENDING", providerSubscriptionId: null, OR: [{ checkoutExpiresAt: null }, { checkoutExpiresAt: { lte: now } }] },
        { status: "ENDED", OR: [{ paidThrough: null }, { paidThrough: { lte: now } }] },
      ],
    },
    data: {
      status: "PENDING", planId: "pro", providerPlanId: config.planId, providerSubscriptionId: null,
      checkoutAttemptId: attemptId, checkoutExpiresAt: expiresAt, checkoutUrl: null,
      providerEventAt: null, paidThrough: null, invoiceContext,
    },
  });
  if (!count) throw new CheckoutConflictError("A checkout is already in progress");

  try {
    await verifyMonthlyPlan(config, plans.pro.monthlyPricePaise);
  } catch (error) {
    await db.subscription.updateMany({ where: { userId, checkoutAttemptId: attemptId }, data: { checkoutExpiresAt: now } });
    throw error;
  }
  // Keep the reservation until its provider expiry when creation is uncertain.
  const checkout = await createHostedCheckout(config, attemptId, expiresAt);
  await db.subscription.update({
    where: { userId, checkoutAttemptId: attemptId },
    data: checkout,
  });
  return { checkoutUrl: checkout.checkoutUrl };
}

// Keep outgoing operation receipts separate from provider event IDs (which
// cannot contain ':'). A new subscription gets a new key, even for the same
// user. A stale Billing tab cannot cancel its replacement.
function cancellationKey(userId: string, providerId: string) {
  return hashToken(`cancel:${userId}:${providerId}`);
}

export async function getBillingSubscription(userId: string) {
  const row = await db.subscription.findUnique({
    where: { userId },
    select: { status: true, paidThrough: true, providerSubscriptionId: true, providerPlanId: true },
  });
  if (!row) return null;
  const { status, paidThrough, providerSubscriptionId, providerPlanId } = row;
  const key = providerSubscriptionId && providerPlanId && status !== "ENDED" && status !== "PENDING"
    ? cancellationKey(userId, providerSubscriptionId) : null;
  const receipts = key ? await db.billingWebhookReceipt.findMany({
    where: { id: { in: [`cancel:${key}`, `scheduled:${key}`] } }, select: { id: true },
  }) : [];
  const cancellation = receipts.some(({ id }) => id === `scheduled:${key}`) ? "scheduled"
    : receipts.length ? "unconfirmed" : null;
  return {
    status, paidThrough, cancellation,
    cancellationKey: status === "ACTIVE" && !cancellation && getCheckoutConfig() ? key : null,
  };
}

export async function requestCancellation(userId: string, key: string) {
  const config = getCheckoutConfig();
  if (!config) throw new CheckoutUnavailableError("Online cancellation is unavailable. Contact support to stop renewal.");

  // Commit the unique claim before calling Razorpay. Never hold a database
  // lock across the network or resend after a timeout with an unknown outcome.
  const claim = `cancel:${key}`;
  const target = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "userId" FROM "Subscription" WHERE "userId" = ${userId} FOR UPDATE`;
    const row = await tx.subscription.findUnique({ where: { userId } });
    if (!row?.providerSubscriptionId || !row.providerPlanId || cancellationKey(userId, row.providerSubscriptionId) !== key) {
      throw new CheckoutConflictError("Subscription changed. Refresh Billing before trying again.");
    }
    if (row.status === "ENDED") return null;
    if (row.status !== "ACTIVE") throw new CheckoutConflictError("Only active subscriptions can be cancelled online.");
    const receipt = await tx.billingWebhookReceipt.createMany({ data: [{ id: claim }], skipDuplicates: true });
    return receipt.count ? { id: row.providerSubscriptionId, planId: row.providerPlanId } : null;
  });
  if (!target) return;
  try {
    await cancelAtCycleEnd(config, target.id, target.planId);
  } catch (error) {
    if (error instanceof RazorpayRequestRejected) {
      await db.billingWebhookReceipt.delete({ where: { id: claim } });
    }
    throw error;
  }
  // Only signed provider events change status, invoices, or paidThrough.
  await db.billingWebhookReceipt.create({ data: { id: `scheduled:${key}` } });
}

const subscriptionEvents = {
  "subscription.charged": "ACTIVE",
  "subscription.pending": "PAST_DUE",
  "subscription.halted": "PAST_DUE",
  "subscription.cancelled": "ENDED",
  "subscription.completed": "ENDED",
  "subscription.expired": "ENDED",
} as const;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function unixDate(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 4_102_444_800) return null;
  return new Date(value * 1000);
}

export async function applyBillingEvent(eventId: string, input: unknown) {
  const event = record(input);
  const kind = event.event;
  if (typeof kind !== "string" || !Object.hasOwn(subscriptionEvents, kind)) return;
  const incoming = subscriptionEvents[kind as keyof typeof subscriptionEvents];
  const eventDate = unixDate(event.created_at);
  const payload = record(event.payload);
  const provider = record(record(payload.subscription).entity);
  const payment = record(record(payload.payment).entity);
  const providerId = provider.id;
  if (!eventDate || typeof providerId !== "string" || typeof provider.plan_id !== "string") {
    throw new BillingEventError("Invalid subscription event");
  }
  const paidThrough = incoming === "ACTIVE" ? unixDate(provider.current_end) : null;
  const paymentId = typeof payment.id === "string" && /^pay_[a-zA-Z0-9_]{1,80}$/.test(payment.id) ? payment.id : null;
  if (incoming === "ACTIVE" && (!paidThrough || !paymentId || payment.status !== "captured" || payment.currency !== "INR")) {
    throw new BillingEventError("Invalid paid subscription event");
  }

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "userId" FROM "Subscription" WHERE "providerSubscriptionId" = ${providerId} FOR UPDATE`;
    const subscription = await tx.subscription.findUnique({
      where: { providerSubscriptionId: providerId },
      include: { plan: { select: { monthlyPricePaise: true } } },
    });
    if (!subscription || subscription.providerPlanId !== provider.plan_id) return;
    if (incoming === "ACTIVE" && payment.amount !== subscription.plan.monthlyPricePaise) {
      throw new BillingEventError("Payment does not match the subscription price");
    }
    const receipt = await tx.billingWebhookReceipt.createMany({ data: [{ id: eventId }], skipDuplicates: true });
    if (receipt.count === 0) return;
    if (incoming === "ACTIVE" && paymentId && subscription.invoiceContext) {
      const issued = await issueBillingInvoice(tx, {
        paymentId, userId: subscription.userId, issuedAt: eventDate,
        totalPaise: subscription.plan.monthlyPricePaise,
        context: subscription.invoiceContext as NonNullable<ReturnType<typeof getInvoiceContext>>,
      });
      if (!issued) return;
    }

    // Razorpay can deliver out of order. Paid service windows only advance.
    // Terminal status wins ties even when events share the same timestamp.
    await tx.$executeRaw`
      UPDATE "Subscription"
      SET "paidThrough" = GREATEST("paidThrough", ${paidThrough}::timestamp),
          "providerEventAt" = GREATEST("providerEventAt", ${eventDate}::timestamp),
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP),
          status = CASE
            WHEN status = 'ENDED' THEN status
            WHEN "providerEventAt" IS NULL OR "providerEventAt" < ${eventDate}::timestamp THEN ${incoming}::"SubscriptionStatus"
            WHEN "providerEventAt" = ${eventDate}::timestamp AND ${incoming} IN ('ENDED', 'ACTIVE') THEN ${incoming}::"SubscriptionStatus"
            ELSE status
          END
      WHERE "providerSubscriptionId" = ${providerId} AND "providerPlanId" = ${provider.plan_id}
    `;
  });
}
