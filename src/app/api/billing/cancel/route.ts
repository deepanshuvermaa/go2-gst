import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { reportOperationalError } from "@/lib/operational-errors";
import { enforceLimit } from "@/lib/rate-limit";
import { CheckoutConflictError, CheckoutUnavailableError, getBillingSubscription, requestCancellation } from "@/lib/subscriptions";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const key = request.headers.get("x-go2gst-cancel-at-cycle-end");
  if (!key || !/^[0-9a-f]{64}$/.test(key)) {
    return NextResponse.json({ error: "Confirm cancellation in Billing." }, { status: 400 });
  }
  const limited = await enforceLimit("billing-cancel", auth.user.id, 10);
  if (limited) return limited;
  try {
    await requestCancellation(auth.user.id, key);
    const subscription = await getBillingSubscription(auth.user.id);
    return NextResponse.json({ subscription }, {
      status: subscription?.cancellation === "unconfirmed" ? 202 : 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof CheckoutConflictError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof CheckoutUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 });
    await reportOperationalError("request_failed", { route: "/api/billing/cancel", method: "POST" });
    return NextResponse.json({ error: "We couldn’t confirm cancellation. Refresh Billing and contact support if needed." }, { status: 502 });
  }
}
