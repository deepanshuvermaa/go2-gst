import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { classifyNotice } from "@/lib/tax-rules";

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length < 12) return NextResponse.json({ error: "Paste the notice text first." }, { status: 400 });
  return NextResponse.json(classifyNotice(text.slice(0, 8000)));
}
