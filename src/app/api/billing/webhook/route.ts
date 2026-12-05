import { NextRequest, NextResponse } from "next/server";
import { isRazorpaySignature } from "@/lib/razorpay";
import { applyBillingEvent, BillingEventError } from "@/lib/subscriptions";
import { reportOperationalError } from "@/lib/operational-errors";
import { readLimitedBody, UploadError, uploadErrorResponse } from "@/lib/uploads";

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-razorpay-signature");
  if (!process.env.RAZORPAY_WEBHOOK_SECRET || !signature) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const raw = await readLimitedBody(request, 128 * 1024);
    if (!isRazorpaySignature(raw, signature)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const eventId = request.headers.get("x-razorpay-event-id");
    if (!eventId || !/^[a-z0-9_-]{1,160}$/i.test(eventId)) {
      return NextResponse.json({ error: "Invalid event ID" }, { status: 400 });
    }
    await applyBillingEvent(eventId, JSON.parse(raw.toString("utf8")));
    return NextResponse.json({ received: true });
  } catch (error) {
    if (error instanceof UploadError) return uploadErrorResponse(error);
    if (error instanceof SyntaxError || error instanceof BillingEventError) {
      return NextResponse.json({ error: "Invalid billing event" }, { status: 400 });
    }
    await reportOperationalError("billing_webhook_failed", { route: "/api/billing/webhook", method: "POST" });
    return NextResponse.json({ error: "Billing event could not be processed" }, { status: 503 });
  }
}
