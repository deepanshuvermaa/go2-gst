import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

// What the account has actually done, so the dashboard can guide a new user to
// the next useful step instead of showing empty pages.
export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  const [bills, statements, accountants, clients, itr, aiUsed] = await Promise.all([
    db.transaction.count({ where: { userId: user.id } }),
    db.gstr2bStatement.count({ where: { userId: user.id } }),
    db.cAClientLink.count({ where: { clientId: user.id, acceptedAt: { not: null } } }),
    user.organizationId ? db.cAClientLink.count({ where: { organizationId: user.organizationId } }) : 0,
    db.iTRComputation.count({ where: { userId: user.id } }),
    db.usageCounter.aggregate({ where: { userId: user.id, resource: "AI_REQUEST" }, _sum: { used: true } }),
  ]);
  return NextResponse.json({
    name: user.name,
    role: user.role,
    disabledFeatures: user.disabledFeatures,
    steps: {
      business: !!user.organization?.gstin,
      firstBill: bills > 0,
      gstr2b: statements > 0,
      accountant: user.role === "CA" ? clients > 0 : accountants > 0,
      itr: itr > 0,
      assistant: (aiUsed._sum.used ?? 0) > 0,
    },
    bills,
  });
}
