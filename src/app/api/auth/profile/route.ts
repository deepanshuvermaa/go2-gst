import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, phone: user.phone } });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { name, email } = await req.json();

  const updated = await db.user.update({
    where: { id: user.id },
    data: { name: name || undefined, email: email || undefined },
  });

  return NextResponse.json({ user: { id: updated.id, name: updated.name, email: updated.email } });
}
