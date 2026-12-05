import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

function contains(value: string): Prisma.StringFilter {
  return { contains: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" };
}

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const params = req.nextUrl.searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 200);
  const category = params.get("category")?.slice(0, 100);
  const vendor = params.get("vendor")?.slice(0, 200);
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  if ([from, to].some((value) => value !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(value))) {
    return NextResponse.json({ error: "Use YYYY-MM-DD for dates" }, { status: 400 });
  }
  const limit = Math.min(50, Math.max(1, Math.trunc(Number(params.get("limit")) || 20)));
  const userId = auth.user.id;
  const where: Prisma.ProcessedDocumentWhereInput = {
    userId,
    category,
    vendor: vendor ? contains(vendor) : undefined,
    date: { gte: from, lte: to },
    OR: q ? [{ text: contains(q) }, { title: contains(q) }, { vendor: contains(q) }, { gstin: contains(q) }] : undefined,
  };
  const [documents, documentCount] = await Promise.all([
    q || category || vendor || from || to
      ? db.processedDocument.findMany({ where, orderBy: [{ date: "desc" }, { id: "desc" }], take: limit })
      : [],
    db.processedDocument.count({ where: { userId } }),
  ]);
  const results = documents.map(({ id, title, vendor, category, amount, date, text }) => {
    const start = q ? Math.max(0, text.toLowerCase().indexOf(q.toLowerCase()) - 40) : 0;
    return { id, title, vendor, category, amount: Number(amount), date, snippet: text.slice(start, start + 160) };
  });
  return NextResponse.json({ results, stats: { documentCount } }, { headers: { "Cache-Control": "private, no-store" } });
}
