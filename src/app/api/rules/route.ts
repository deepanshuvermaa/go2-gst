import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { validateRuleSchema } from "@/lib/correction-rules";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  if (!user.organizationId) return NextResponse.json({ error: "Business profile required" }, { status: 403 });

  const rules = await db.correctionRule.findMany({
    where: { orgId: user.organizationId },
    orderBy: { priority: "desc" },
  });
  return NextResponse.json({ rules });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  if (!user.organizationId) return NextResponse.json({ error: "Business profile required" }, { status: 403 });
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
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  if (!user.organizationId) return NextResponse.json({ error: "Business profile required" }, { status: 403 });

  const { id } = await req.json();
  if (user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (typeof id !== "string") return NextResponse.json({ error: "Rule ID required" }, { status: 400 });
  const { count } = await db.correctionRule.deleteMany({ where: { id, orgId: user.organizationId } });
  if (!count) return NextResponse.json({ error: "Rule unavailable" }, { status: 404 });
  return NextResponse.json({ success: true });
}
