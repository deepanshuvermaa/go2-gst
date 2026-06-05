import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import crypto from "crypto";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!user.organizationId) {
    return NextResponse.json({ org: null });
  }

  const org = await db.organization.findUnique({ where: { id: user.organizationId } });
  return NextResponse.json({ org });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { name, gstin, pan, address, city, state, stateCode, pincode, phone, email, bankName, bankAccount, bankIfsc, bankBranch, upiId } = body;

  let orgId = user.organizationId;

  if (!orgId) {
    // Create org and link user
    const org = await db.organization.create({
      data: { name: name || "My Business", gstin, pan, address, city, state, stateCode, pincode, phone, email, bankName, bankAccount, bankIfsc, bankBranch, upiId },
    });
    await db.user.update({ where: { id: user.id }, data: { organizationId: org.id } });
    return NextResponse.json({ org });
  }

  const org = await db.organization.update({
    where: { id: orgId },
    data: { name, gstin, pan, address, city, state, stateCode, pincode, phone, email, bankName, bankAccount, bankIfsc, bankBranch, upiId },
  });

  return NextResponse.json({ org });
}

// Generate a one-time Telegram link token
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const token = crypto.randomBytes(12).toString("hex"); // 24-char hex
  await db.user.update({ where: { id: user.id }, data: { telegramLinkToken: token } });

  return NextResponse.json({
    token,
    telegramChatId: user.telegramChatId || null,
    botUrl: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME || "Go2GSTBot"}`,
  });
}
