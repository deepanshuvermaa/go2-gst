import { createHmac } from "node:crypto";
import { matchesSecret } from "./service-auth";

export function getCheckoutConfig() {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret, RAZORPAY_PRO_MONTHLY_PLAN_ID: planId,
    RAZORPAY_WEBHOOK_SECRET: webhookSecret, RAZORPAY_LOCAL_API_PORT: localPort } = process.env;
  if (process.env.RAZORPAY_ENABLE_CHECKOUT !== "true" || !/^rzp_(test|live)_[a-zA-Z0-9]+$/.test(keyId ?? "") ||
      !secret || !webhookSecret || !/^plan_[a-zA-Z0-9]+$/.test(planId ?? "")) return null;
  if (localPort && (!/^\d{1,5}$/.test(localPort) || Number(localPort) > 65535 || !keyId!.startsWith("rzp_test_"))) return null;
  return {
    url: localPort ? `http://127.0.0.1:${localPort}/v1/` : "https://api.razorpay.com/v1/",
    authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`,
    planId: planId!,
  };
}

export function isRazorpaySignature(body: Buffer, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  return secret ? matchesSecret(signature, createHmac("sha256", secret).update(body).digest("hex")) : false;
}

type Config = NonNullable<ReturnType<typeof getCheckoutConfig>>;

export class RazorpayRequestRejected extends Error {}

async function call(config: Config, path: string, body?: object) {
  const response = await fetch(new URL(path, config.url), {
    method: body ? "POST" : "GET",
    headers: { Authorization: config.authorization, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status >= 400 && response.status < 500 && response.status !== 408) {
      throw new RazorpayRequestRejected("Razorpay rejected request");
    }
    throw new Error("Razorpay rejected request");
  }
  return response.json();
}

export async function verifyMonthlyPlan(config: Config, amount: number) {
  const plan = await call(config, `plans/${config.planId}`);
  if (plan?.id !== config.planId || plan.period !== "monthly" || plan.interval !== 1 ||
      plan.item?.currency !== "INR" || plan.item?.amount !== amount) {
    throw new Error("Razorpay plan does not match the Go2GST catalog");
  }
}

export async function paymentRefunds(config: Config, paymentId: string, totalPaise: number) {
  if (!/^pay_[a-zA-Z0-9_]{1,80}$/.test(paymentId)) throw new Error("Invalid payment reference");
  const result = await call(config, `payments/${paymentId}/refunds`);
  if (!Array.isArray(result?.items) || result.count !== result.items.length) throw new Error("Unexpected refund response");
  // Keep banking details, notes and provider identifiers out of the response.
  return result.items.map((item: Record<string, unknown>) => {
    const { payment_id, amount, currency, status } = item;
    if (payment_id !== paymentId || currency !== "INR" || typeof amount !== "number" ||
        !Number.isSafeInteger(amount) || amount < 1 || amount > totalPaise ||
        (status !== "pending" && status !== "processed" && status !== "failed")) {
      throw new Error("Unexpected refund details");
    }
    return { amountPaise: amount, status };
  });
}

export async function createHostedCheckout(config: Config, attemptId: string, expiresAt: Date) {
  const subscription = await call(config, "subscriptions", {
    plan_id: config.planId,
    total_count: 12,
    quantity: 1,
    customer_notify: true,
    expire_by: Math.floor(expiresAt.getTime() / 1000),
    notes: { go2gst_checkout: attemptId },
  });
  const url = typeof subscription?.short_url === "string" ? URL.parse(subscription.short_url) : null;
  if (!/^sub_[a-zA-Z0-9]+$/.test(subscription?.id ?? "") || subscription.plan_id !== config.planId ||
      !url || url.protocol !== "https:" || !["rzp.io", "pay.razorpay.com"].includes(url.hostname) || url.username || url.password) {
    throw new Error("Unexpected Razorpay checkout response");
  }
  return { providerSubscriptionId: subscription.id as string, checkoutUrl: url.href };
}

export async function cancelAtCycleEnd(config: Config, subscriptionId: string, planId: string) {
  if (!/^sub_[a-zA-Z0-9]+$/.test(subscriptionId)) throw new Error("Invalid Razorpay subscription");
  const subscription = await call(config, `subscriptions/${subscriptionId}/cancel`, { cancel_at_cycle_end: true });
  // Razorpay normally keeps the subscription active until the cycle ends.
  if (subscription?.id !== subscriptionId || subscription.plan_id !== planId ||
      !["active", "cancelled"].includes(subscription.status)) {
    throw new Error("Unexpected Razorpay cancellation response");
  }
}
