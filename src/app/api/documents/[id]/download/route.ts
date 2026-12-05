import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { signDocument } from "@/lib/storage";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const transaction = await db.transaction.findFirst({
    where: { id, userId: auth.user.id },
    select: { imageUrl: true, organizationId: true },
  });
  const url = transaction?.imageUrl
    ? await signDocument(transaction.imageUrl, auth.user.id, transaction.organizationId)
    : null;
  if (!url) return NextResponse.json({ error: "Document unavailable" }, { status: 404 });
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
