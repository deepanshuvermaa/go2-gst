import { NextRequest, NextResponse } from "next/server";
import { searchHSN } from "@/lib/hsn";
import { requireUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const q = req.nextUrl.searchParams.get("q") || "";
  if (q.length < 2) return NextResponse.json({ results: [] });
  const results = searchHSN(q, 10);
  return NextResponse.json({ results });
}
