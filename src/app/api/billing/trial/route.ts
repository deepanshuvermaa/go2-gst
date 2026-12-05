import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { startTrial } from "@/lib/entitlements";

export async function POST() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const endsAt = await startTrial(auth.user.id);
  if (!endsAt) return NextResponse.json({ error: "A trial is unavailable for this account" }, { status: 409 });
  return NextResponse.json({ endsAt }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
