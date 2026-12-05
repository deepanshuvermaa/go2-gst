import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { LATEST_AY } from "@/lib/itr";
import { reconcileFromGST } from "@/lib/itr/reconcile";

/**
 * POST /api/itr/reconcile — Stage A. Aggregate the user's stored GST/bank data
 * into income heads with source-document traceability, and list the gaps the
 * user must fill (salary, capital gains, etc.).
 *
 * Body: { assessmentYear?: string }
 */
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const body = await req.json().catch(() => ({}));
  const assessmentYear = body.assessmentYear || LATEST_AY;

  try {
    const reconciled = await reconcileFromGST(user.id, assessmentYear);
    return NextResponse.json(reconciled);
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
