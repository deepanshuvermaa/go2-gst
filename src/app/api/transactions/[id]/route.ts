import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { BillError, findDuplicateBill, lineItemCreate, parseBillPatch } from "@/lib/bills";
import { isDocumentPath } from "@/lib/storage";
import { stateCodeFromGstin } from "@/lib/validate";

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
    if ([patch.totalCgst, patch.totalSgst, patch.totalIgst, patch.totalCess].some((value) => value !== undefined)) {
      data.totalTax = ["totalCgst", "totalSgst", "totalIgst", "totalCess"].reduce((sum, key) =>
        sum + Number((key in data ? data[key] : current[key as keyof typeof current]) ?? 0), 0);
    }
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
      data.buyerStateCode = current.sellerStateCode || stateCodeFromGstin(sellerGstin);
      data.placeOfSupplyCode = patch.placeOfSupplyCode || data.buyerStateCode;
    } else if (direction === "INCOME") {
      const nextBuyerState = patch.buyerStateCode === undefined && patch.buyerGstin === undefined
        ? current.buyerStateCode : patch.buyerStateCode || stateCodeFromGstin(buyerGstin);
      const pos = patch.placeOfSupplyCode === undefined
        ? current.placeOfSupplyCode || nextBuyerState : patch.placeOfSupplyCode || nextBuyerState;
      data.buyerStateCode = nextBuyerState;
      data.placeOfSupplyCode = pos;
      const orgState = auth.user.organization?.stateCode || stateCodeFromGstin(orgGstin);
      if (patch.supplyType === undefined && orgState && pos && (current.supplyType === "INTRA_STATE" || current.supplyType === "INTER_STATE" || !current.supplyType)) {
        data.supplyType = pos === orgState ? "INTRA_STATE" : "INTER_STATE";
      }
    }
    const updated = await db.$transaction(async (tx) => {
      if (patch.lineItems) {
        const items = lineItemCreate(patch.lineItems);
        const ids = patch.lineItems.map((item) => item.id);
        if (ids.some((itemId) => itemId !== undefined)) {
          // The bill editor sends the complete set. Keep original IDs, discounts and rate metadata.
          const existing = new Set(current.lineItems.map((item) => item.id));
          if (ids.length !== existing.size || new Set(ids).size !== ids.length ||
              ids.some((itemId) => typeof itemId !== "string" || !existing.has(itemId))) {
            throw new BillError("The items have changed. Reopen the bill before saving.", 409);
          }
          for (const [index, item] of items.entries()) {
            const { count } = await tx.lineItem.updateMany({
              where: { transactionId: id, id: ids[index] as string },
              data: item,
            });
            if (count !== 1) throw new BillError("Reopen the bill before saving.", 409);
          }
        } else {
          await tx.lineItem.deleteMany({ where: { transactionId: id } });
          if (items.length) await tx.lineItem.createMany({ data: items.map((item) => ({ ...item, transactionId: id })) });
        }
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
