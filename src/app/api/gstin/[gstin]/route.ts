import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { STATE_CODES, validateGSTIN } from "@/lib/validate";

export async function GET(_: NextRequest, { params }: { params: Promise<{ gstin: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const gstin = (await params).gstin.trim().toUpperCase();
  const { valid, stateCode } = validateGSTIN(gstin);
  if (!valid) return NextResponse.json({ error: "Invalid GSTIN format or checksum" }, { status: 400 });
  return NextResponse.json({ gstin, valid, stateCode, state: stateCode ? STATE_CODES[stateCode] ?? null : null, status: "unverified" });
}
