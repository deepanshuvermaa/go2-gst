import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, phone: user.phone } });
}

export async function PUT(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!name || name.length > 80) return NextResponse.json({ error: "Enter your name (up to 80 characters)" }, { status: 400 });
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }

  const updated = await db.user.update({
    where: { id: user.id },
    data: { name, email: email || undefined },
  }).catch((error: unknown) => {
    if ((error as { code?: string }).code === "P2002") return null;
    throw error;
  });
  if (!updated) return NextResponse.json({ error: "That email is already linked to another account" }, { status: 409 });

  return NextResponse.json({ user: { id: updated.id, name: updated.name, email: updated.email } });
}
