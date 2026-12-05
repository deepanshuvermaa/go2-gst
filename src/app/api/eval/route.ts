import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { runEval, saveGroundTruth } from "@/lib/eval-framework";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  if (!user.organizationId) return NextResponse.json({ error: "Business profile required" }, { status: 403 });

  const result = await runEval(user.organizationId, user.id);
  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  if (!user.organizationId) return NextResponse.json({ error: "Business profile required" }, { status: 403 });

  const { transactionId, correctedData, notes } = await req.json();
  if (typeof transactionId !== "string" || !correctedData || typeof correctedData !== "object" || Array.isArray(correctedData)) {
    return NextResponse.json({ error: "transactionId and correctedData required" }, { status: 400 });
  }

  const gt = await saveGroundTruth(transactionId, user.organizationId, user.id, correctedData, notes);
  if (!gt) return NextResponse.json({ error: "Transaction unavailable" }, { status: 404 });
  return NextResponse.json({ groundTruth: gt });
}
