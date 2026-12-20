import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { openDocument } from "@/lib/storage";

const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const transaction = await db.transaction.findFirst({
    where: { id, userId: auth.user.id },
    select: { imageUrl: true, organizationId: true },
  });
  const document = transaction?.imageUrl
    ? await openDocument(transaction.imageUrl, auth.user.id, transaction.organizationId)
    : null;
  if (!document) return NextResponse.json({ error: "Document unavailable" }, { status: 404 });
  if (document.kind === "url") return NextResponse.redirect(document.url, { headers: privateHeaders });
  return new NextResponse(document.bytes, {
    headers: {
      ...privateHeaders,
      "Content-Type": document.contentType,
      "Content-Disposition": "attachment",
    },
  });
}
