import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { monthRange, parseReportingMonth } from "@/lib/reporting-period";
import { acceptClientInvitation, getBulkReconciliation, getCAClients, getClientInvitations, getClientSummary, inviteClient, normalizeClientPhone, parseBulkClientIds, revokeClientLink } from "@/lib/ca-portal";
import { enforceLimit } from "@/lib/rate-limit";
import { readLimitedBody, UploadError, uploadErrorResponse } from "@/lib/uploads";

// Admins run their own business on Go2GST too, so they work with accountants as owners.
const isOwner = (role: string) => role === "CLIENT" || role === "ADMIN";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  if (isOwner(user.role)) {
    return NextResponse.json({ role: "CLIENT", invitations: await getClientInvitations(user.phone, user.id) }, { headers: privateHeaders });
  }
  if (user.role === "CA") {
    const period = req.nextUrl.searchParams.get("period");
    const month = parseReportingMonth(period);
    if (period !== null && !month) return NextResponse.json({ error: "Invalid reporting period" }, { status: 400 });
    const clients = user.organizationId ? await getCAClients(user.organizationId, month ?? undefined) : [];
    return NextResponse.json({ role: user.role, hasOrganization: !!user.organizationId, clients }, { headers: privateHeaders });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  let data;
  try {
    data = JSON.parse((await readLimitedBody(req, 4096)).toString("utf8"));
  } catch (error) {
    if (error instanceof UploadError) return uploadErrorResponse(error);
    if (!(error instanceof SyntaxError)) throw error;
    data = null;
  }
  if (!data || typeof data !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  if (isOwner(user.role) && data.action === "becomeAccountant") {
    const { db } = await import("@/lib/db");
    await db.user.update({ where: { id: user.id }, data: { role: "CA" } });
    return NextResponse.json({ success: true, role: "CA" });
  }

  if (isOwner(user.role)) {
    if (typeof data.organizationId !== "string" || !["accept", "revoke"].includes(data.action)) {
      return NextResponse.json({ error: "Invalid invitation action" }, { status: 400 });
    }
    if (data.action === "accept") {
      const accepted = await acceptClientInvitation(data.organizationId, user.phone, user.id);
      if (!accepted) return NextResponse.json({ error: "Invitation unavailable" }, { status: 404 });
    } else {
      await revokeClientLink(data.organizationId, user.id);
    }
    return NextResponse.json({ success: true });
  }

  if (user.role !== "CA" || !user.organizationId) {
    return NextResponse.json({ error: "An accountant account with a business profile is required" }, { status: 403 });
  }
  if (data.action === "invite") {
    const phone = normalizeClientPhone(data.phone);
    if (!phone || phone === user.phone) return NextResponse.json({ error: "Enter a valid client phone number" }, { status: 400 });
    await inviteClient(user.organizationId, phone);
    return NextResponse.json({ success: true }, { status: 202 });
  }
  if (data.action === "clientSummary") {
    const { clientId, month, year } = data;
    const invoiceDate = monthRange(month, year);
    if (typeof clientId !== "string" || !invoiceDate) {
      return NextResponse.json({ error: "Invalid client or reporting period" }, { status: 400 });
    }
    const summary = await getClientSummary(user.organizationId, clientId, month, year, invoiceDate);
    if (!summary) return NextResponse.json({ error: "Client unavailable" }, { status: 404 });
    return NextResponse.json(summary, { headers: privateHeaders });
  }
  if (data.action === "bulkReconciliation") {
    const month = parseReportingMonth(data.period);
    const clientIds = parseBulkClientIds(data.clientIds);
    if (!month || !clientIds) return NextResponse.json({ error: "Choose one to ten distinct clients and a reporting month" }, { status: 400 });
    const limited = await enforceLimit("ca-bulk-reconciliation", user.id, 12);
    if (limited) return limited;
    const results = await getBulkReconciliation(user.organizationId, clientIds, month.period);
    if (!results) return NextResponse.json({ error: "One or more clients are unavailable" }, { status: 404 });
    return NextResponse.json({ results }, { headers: privateHeaders });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
