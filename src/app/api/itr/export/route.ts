import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * GET /api/itr/export?ay=2026-27&format=json|worksheet
 * Returns the persisted portal ITR-JSON or the human worksheet HTML for a saved
 * computation. Blocks the JSON download if the engine⇄JSON cross-check failed.
 */
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const ay = req.nextUrl.searchParams.get("ay");
  const format = req.nextUrl.searchParams.get("format") || "json";
  if (!ay || !/^\d{4}-\d{2}$/.test(ay)) return NextResponse.json({ error: "Invalid assessment year" }, { status: 400 });

  const c = await db.iTRComputation.findUnique({
    where: { userId_assessmentYear: { userId: user.id, assessmentYear: ay } },
    select: { itrJson: true, worksheetHtml: true, selectedForm: true },
  });
  if (!c) return NextResponse.json({ error: "Not found — compute and save first" }, { status: 404 });

  if (format === "worksheet") {
    if (!c.worksheetHtml) return NextResponse.json({ error: "No worksheet" }, { status: 404 });
    return new NextResponse(c.worksheetHtml, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="ITR-worksheet-${ay}.html"`,
      },
    });
  }

  const json = c.itrJson as { crossCheck?: { reconciled?: boolean; diff?: number } } | null;
  if (json?.crossCheck && json.crossCheck.reconciled === false) {
    return NextResponse.json(
      {
        error: "Cross-check failed — engine and export totals differ. Do NOT file. Recompute.",
        diff: json.crossCheck.diff,
      },
      { status: 409 },
    );
  }

  return new NextResponse(JSON.stringify(c.itrJson, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${c.selectedForm || "ITR"}-${ay}.json"`,
    },
  });
}
