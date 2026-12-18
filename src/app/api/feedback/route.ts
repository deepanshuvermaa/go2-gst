import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { enforceLimit } from "@/lib/rate-limit";

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// Users send feedback here, and the app reports browser errors here, so admins
// can see what is troubling real users.
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const limited = await enforceLimit("feedback", auth.user.id, 20);
  if (limited) return limited;
  const body = await req.json().catch(() => null);
  const page = clean(body?.page, 160).match(/^\/[\w\-/[\]]*$/)?.[0] ?? null;

  if (body?.kind === "error") {
    const message = clean(body.message, 300);
    if (!message) return NextResponse.json({ error: "Missing error message" }, { status: 400 });
    await db.errorEvent.create({ data: { event: "client_error", source: "client", route: page, userId: auth.user.id, message } });
    return NextResponse.json({ ok: true }, { status: 201 });
  }

  const message = clean(body?.message, 2000);
  if (!message) return NextResponse.json({ error: "Write a few words about what happened" }, { status: 400 });
  const rating = Number.isInteger(body?.rating) && body.rating >= 1 && body.rating <= 5 ? body.rating : null;
  await db.feedback.create({ data: { userId: auth.user.id, page, rating, message } });
  const webhook = process.env.GO2GST_FEEDBACK_WEBHOOK?.trim();
  if (webhook) {
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page, rating, message, userId: auth.user.id }),
    }).catch(() => undefined);
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
