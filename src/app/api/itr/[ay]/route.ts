import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

/** GET /api/itr/[ay] — fetch a saved computation for an assessment year. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ ay: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { ay } = await params;
  const computation = await db.iTRComputation.findUnique({
    where: { userId_assessmentYear: { userId: user.id, assessmentYear: ay } },
    include: { deductionProofs: true },
  });

  if (!computation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ computation });
}

/** PATCH /api/itr/[ay] — update status or reminder preference. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ ay: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { ay } = await params;
  const body = await req.json().catch(() => ({}));
  const data: { status?: string; remindersEnabled?: boolean } = {};
  if (body.status && ["DRAFT", "REVIEWED", "FILED"].includes(body.status)) data.status = body.status;
  if (typeof body.remindersEnabled === "boolean") data.remindersEnabled = body.remindersEnabled;

  if (Object.keys(data).length === 0) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  const existing = await db.iTRComputation.findUnique({
    where: { userId_assessmentYear: { userId: user.id, assessmentYear: ay } },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const updated = await db.iTRComputation.update({ where: { id: existing.id }, data });
  return NextResponse.json({ computation: updated });
}

/** DELETE /api/itr/[ay] — discard a draft computation. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ ay: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { ay } = await params;
  const existing = await db.iTRComputation.findUnique({
    where: { userId_assessmentYear: { userId: user.id, assessmentYear: ay } },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db.iTRComputation.delete({ where: { id: existing.id } });
  return NextResponse.json({ deleted: true });
}
