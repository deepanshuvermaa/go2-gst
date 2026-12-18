import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATE_CODES, validateGSTIN } from "@/lib/validate";
import crypto from "crypto";
import { hashToken } from "@/lib/service-auth";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  return NextResponse.json({
    org: user.organization,
    telegramConfigured: !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const body = await req.json();
  const { name, pan, address, city, pincode, phone, email, bankName, bankAccount, bankIfsc, bankBranch, upiId } = body;
  let { gstin, state, stateCode } = body;
  if (typeof gstin === "string" && gstin.trim()) {
    gstin = gstin.trim().toUpperCase();
    const check = validateGSTIN(gstin);
    if (!check.valid) return NextResponse.json({ error: "That GSTIN is not valid. Check the 15 characters and try again." }, { status: 400 });
    // The GSTIN fixes the registration state; keep the profile consistent with it.
    stateCode = check.stateCode;
    state = STATE_CODES[check.stateCode!] ?? state;
  } else {
    gstin = null;
  }

  const profile = { name, gstin, pan, address, city, state, stateCode, pincode, phone, email, bankName, bankAccount, bankIfsc, bankBranch, upiId };
  const org = await db.organization.upsert({
    where: { ownerId: user.id },
    create: { ...profile, name: name || "My Business", ownerId: user.id },
    update: profile,
  });

  return NextResponse.json({ org });
}

// Generate a one-time Telegram link token
export async function POST() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const token = crypto.randomBytes(12).toString("hex"); // 24-char hex
  await db.user.update({
    where: { id: user.id },
    data: { telegramLinkToken: hashToken(token), telegramLinkExpiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  });

  return NextResponse.json({
    token,
    telegramChatId: user.telegramChatId || null,
    botUrl: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME || "Go2GSTBot"}`,
  });
}
