import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { validateRuleSchema } from "@/lib/correction-rules";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rules = await db.correctionRule.findMany({
    where: { orgId: user.organizationId },
    orderBy: { priority: "desc" },
  });
  return NextResponse.json({ rules });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === "CLIENT") return NextResponse.json({ error: "Only CA/Admin can create rules" }, { status: 403 });

  const { name, description, conditions, actions, priority, scope } = await req.json();

  const errors = validateRuleSchema(conditions, actions);
  if (errors.length > 0) return NextResponse.json({ errors }, { status: 400 });

  const rule = await db.correctionRule.create({
    data: { orgId: user.organizationId, name, description, conditions, actions, priority: priority || 50, scope, createdBy: user.id },
  });

  return NextResponse.json({ rule });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await req.json();
  await db.correctionRule.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
