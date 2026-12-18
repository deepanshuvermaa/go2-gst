import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { BillError, findDuplicateBill, lineItemCreate, parseBillPatch } from "@/lib/bills";
import { isDocumentPath } from "@/lib/storage";

async function owned(userId: string, id: string) {
  return db.transaction.findFirst({ where: { id, userId }, include: { lineItems: true }, omit: { imageUrl: false } });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const row = await owned(auth.user.id, id);
  if (!row) return NextResponse.json({ error: "Bill not found" }, { status: 404 });
  const { imageUrl, ...rest } = row;
  return NextResponse.json({
    transaction: { ...rest, hasOriginal: imageUrl !== null && isDocumentPath(imageUrl, auth.user.id, row.organizationId) },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const current = await owned(auth.user.id, id);
  if (!current) return NextResponse.json({ error: "Bill not found" }, { status: 404 });
  try {
    const patch = parseBillPatch(await req.json());
    const direction = patch.transactionDirection ?? current.transactionDirection;
    const duplicate = await findDuplicateBill(auth.user.id, {
      transactionDirection: direction,
      invoiceNumber: patch.invoiceNumber === undefined ? current.invoiceNumber : patch.invoiceNumber,
      sellerGstin: patch.sellerGstin === undefined ? current.sellerGstin : patch.sellerGstin,
      sellerName: patch.sellerName === undefined ? current.sellerName : patch.sellerName,
      excludeId: id,
    });
    if (duplicate) throw new BillError("Another record already uses this invoice number.", 409);

    const data = Object.fromEntries(Object.entries(patch).filter(([key, value]) => key !== "lineItems" && value !== undefined));
    if (direction === "INCOME") data.itcEligible = false;
    const orgGstin = auth.user.organization?.gstin?.toUpperCase();
    const sellerGstin = (patch.sellerGstin === undefined ? current.sellerGstin : patch.sellerGstin)?.toUpperCase();
    const buyerGstin = (patch.buyerGstin === undefined ? current.buyerGstin : patch.buyerGstin)?.toUpperCase();
    if (direction === "INCOME" && orgGstin && sellerGstin !== orgGstin && (!buyerGstin || buyerGstin === orgGstin)) {
      data.sellerName = auth.user.organization?.name ?? current.buyerName;
      data.sellerGstin = auth.user.organization?.gstin ?? current.buyerGstin;
      data.sellerState = auth.user.organization?.state ?? current.buyerState;
      data.sellerStateCode = auth.user.organization?.stateCode ?? current.buyerStateCode;
      data.buyerName = patch.sellerName === undefined ? current.sellerName : patch.sellerName;
      data.buyerGstin = patch.sellerGstin === undefined ? current.sellerGstin : patch.sellerGstin;
      data.buyerState = patch.sellerState === undefined ? current.sellerState : patch.sellerState;
      data.buyerStateCode = current.sellerStateCode;
      data.placeOfSupplyCode = current.sellerStateCode ?? current.buyerStateCode ?? auth.user.organization?.stateCode;
    }
    const updated = await db.$transaction(async (tx) => {
      if (patch.lineItems) {
        await tx.lineItem.deleteMany({ where: { transactionId: id } });
        await tx.lineItem.createMany({ data: lineItemCreate(patch.lineItems).map((item) => ({ ...item, transactionId: id })) });
      }
      return tx.transaction.update({ where: { id }, data, include: { lineItems: true } });
    });
    return NextResponse.json({ transaction: updated });
  } catch (error) {
    if (error instanceof BillError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;
  const current = await owned(auth.user.id, id);
  if (!current) return NextResponse.json({ error: "Bill not found" }, { status: 404 });
  await db.transaction.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
