import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runEval, saveGroundTruth } from "@/lib/eval-framework";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await runEval(user.organizationId);
  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { transactionId, correctedData, notes } = await req.json();
  if (!transactionId || !correctedData) {
    return NextResponse.json({ error: "transactionId and correctedData required" }, { status: 400 });
  }

  const gt = await saveGroundTruth(transactionId, user.organizationId, user.id, correctedData, notes);
  return NextResponse.json({ groundTruth: gt });
}
