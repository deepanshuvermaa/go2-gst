import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { checklistForRegime } from "@/lib/itr";

/** GET /api/itr/deductions?ay=2026-27&regime=old — checklist + saved proofs. */
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const ay = req.nextUrl.searchParams.get("ay");
  const regime = (req.nextUrl.searchParams.get("regime") as "old" | "new") || "old";
  const checklist = checklistForRegime(regime);

  let proofs: unknown[] = [];
  if (ay) {
    const c = await db.iTRComputation.findUnique({
      where: { userId_assessmentYear: { userId: user.id, assessmentYear: ay } },
      include: { deductionProofs: true },
    });
    proofs = c?.deductionProofs ?? [];
  }

  return NextResponse.json({ checklist, proofs });
}

/** POST /api/itr/deductions — add a deduction proof to a saved computation. */
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const body = await req.json().catch(() => ({}));
  const { assessmentYear, section, amount, description, documentUrl } = body;
  if (!assessmentYear || !section || amount == null) {
    return NextResponse.json({ error: "assessmentYear, section and amount are required" }, { status: 400 });
  }

  const c = await db.iTRComputation.findUnique({
    where: { userId_assessmentYear: { userId: user.id, assessmentYear } },
    select: { id: true },
  });
  if (!c) return NextResponse.json({ error: "Compute & save the ITR first" }, { status: 404 });

  const proof = await db.deductionProof.create({
    data: {
      itrId: c.id,
      section: String(section),
      amount: Number(amount),
      description: description ? String(description) : null,
      documentUrl: documentUrl ? String(documentUrl) : null,
      verified: !!documentUrl,
    },
  });

  return NextResponse.json({ proof });
}
