import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isDocumentPath } from "@/lib/storage";
import { BillError, findDuplicateBill, lineItemCreate, parseBillPatch } from "@/lib/bills";
import { stateCodeFromGstin, validateGSTIN } from "@/lib/validate";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const url = req.nextUrl;
  const month = url.searchParams.get("month") ? parseInt(url.searchParams.get("month")!) : undefined;
  const year = url.searchParams.get("year") ? parseInt(url.searchParams.get("year")!) : undefined;
  const page = parseInt(url.searchParams.get("page") || "1");
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "20"), 200);
  const state = url.searchParams.get("state");
  const supplyType = url.searchParams.get("supplyType");
  const productType = url.searchParams.get("productType");
  const direction = url.searchParams.get("direction");
  const vendorGstin = url.searchParams.get("vendorGstin");
  const q = url.searchParams.get("q")?.trim();

  const where: Record<string, unknown> = { userId: user.id };

  if (year && month) {
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 1));
    where.invoiceDate = { gte: start, lt: end };
  } else if (year) {
    where.invoiceDate = { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };
  }
  if (state) where.sellerState = state;
  if (supplyType) where.supplyType = supplyType;
  if (direction === "INCOME" || direction === "EXPENSE") where.transactionDirection = direction;
  if (vendorGstin) where.sellerGstin = vendorGstin;
  if (productType) where.lineItems = { some: { productType } };
  if (q) {
    where.OR = [
      { invoiceNumber: { contains: q, mode: "insensitive" } },
      { sellerName: { contains: q, mode: "insensitive" } },
      { buyerName: { contains: q, mode: "insensitive" } },
      { sellerGstin: { contains: q, mode: "insensitive" } },
      { buyerGstin: { contains: q, mode: "insensitive" } },
    ];
  }

  const [rows, total] = await Promise.all([
    db.transaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: { lineItems: true },
      omit: { imageUrl: false },
    }),
    db.transaction.count({ where }),
  ]);

  const summaryWhere = { userId: user.id, transactionDirection: "EXPENSE" as const };
  const summary = await db.transaction.aggregate({
    where: summaryWhere,
    _sum: { grandTotal: true, totalCgst: true, totalSgst: true, totalIgst: true },
    _count: true,
  });

  const totalGST = Number(summary._sum.totalCgst || 0) + Number(summary._sum.totalSgst || 0) + Number(summary._sum.totalIgst || 0);
  const itcSum = await db.transaction.aggregate({
    where: { ...summaryWhere, itcEligible: true },
    _sum: { totalCgst: true, totalSgst: true, totalIgst: true },
  });
  const itcClaimable = Number(itcSum._sum.totalCgst || 0) + Number(itcSum._sum.totalSgst || 0) + Number(itcSum._sum.totalIgst || 0);

  return NextResponse.json({
    transactions: rows.map(({ imageUrl, ...row }) => ({
      ...row,
      hasOriginal: imageUrl !== null && isDocumentPath(imageUrl, user.id, row.organizationId),
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
    summary: {
      totalExpenses: Number(summary._sum.grandTotal || 0),
      totalGST,
      itcClaimable,
      billCount: summary._count,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  try {
    const body = await req.json();
    const patch = parseBillPatch(body);
    const direction = patch.transactionDirection ?? "EXPENSE";
    const duplicate = await findDuplicateBill(auth.user.id, {
      transactionDirection: direction,
      invoiceNumber: patch.invoiceNumber,
      sellerGstin: patch.sellerGstin,
      sellerName: patch.sellerName,
    });
    if (duplicate) throw new BillError(`This ${direction === "INCOME" ? "sale" : "bill"} is already recorded.`, 409);

    const org = auth.user.organization;
    const buyerStateCode = direction === "INCOME" ? (patch.buyerStateCode || stateCodeFromGstin(patch.buyerGstin)) : org?.stateCode;
    const sellerStateCode = direction === "INCOME" ? org?.stateCode : (patch.sellerStateCode || stateCodeFromGstin(patch.sellerGstin));
    const interState = !!(org?.stateCode && (direction === "INCOME" ? buyerStateCode : sellerStateCode) && org.stateCode !== (direction === "INCOME" ? buyerStateCode : sellerStateCode));
    const items = patch.lineItems?.length ? lineItemCreate(patch.lineItems) : [{
      slNo: 1,
      description: patch.category || (direction === "INCOME" ? "Sale" : "Purchase"),
      hsnCode: typeof body.hsnCode === "string" ? body.hsnCode : null,
      quantity: 1,
      unit: "NOS",
      taxableValue: patch.subtotal ?? 0,
      gstRatePercent: Number(body.gstRatePercent) || 0,
      cgstAmount: patch.totalCgst,
      sgstAmount: patch.totalSgst,
      igstAmount: patch.totalIgst,
      lineTotal: patch.grandTotal ?? 0,
    }];
    const tax = (patch.totalCgst ?? 0) + (patch.totalSgst ?? 0) + (patch.totalIgst ?? 0);
    const created = await db.transaction.create({
      data: {
        userId: auth.user.id,
        organizationId: auth.user.organizationId,
        documentType: "TAX_INVOICE",
        invoiceNumber: patch.invoiceNumber,
        invoiceDate: patch.invoiceDate ?? new Date(),
        sellerName: direction === "INCOME" ? org?.name : patch.sellerName,
        sellerGstin: direction === "INCOME" ? org?.gstin : patch.sellerGstin,
        sellerGstinValid: (direction === "INCOME" ? org?.gstin : patch.sellerGstin) ? validateGSTIN((direction === "INCOME" ? org?.gstin : patch.sellerGstin)!).valid : null,
        sellerState: direction === "INCOME" ? org?.state : patch.sellerState,
        sellerStateCode,
        buyerName: direction === "INCOME" ? patch.buyerName : org?.name,
        buyerGstin: direction === "INCOME" ? patch.buyerGstin : org?.gstin,
        buyerState: direction === "INCOME" ? patch.buyerState : org?.state,
        buyerStateCode,
        placeOfSupplyCode: patch.placeOfSupplyCode ?? (direction === "INCOME" ? buyerStateCode : org?.stateCode),
        supplyType: patch.supplyType ?? (interState ? "INTER_STATE" : "INTRA_STATE"),
        reverseCharge: patch.reverseCharge ?? false,
        subtotal: patch.subtotal,
        totalCgst: patch.totalCgst,
        totalSgst: patch.totalSgst,
        totalIgst: patch.totalIgst,
        totalTax: patch.totalTax ?? tax,
        grandTotal: patch.grandTotal ?? (Number(patch.subtotal || 0) + tax),
        itcEligible: direction === "EXPENSE" ? (patch.itcEligible ?? !!patch.sellerGstin) : false,
        category: patch.category,
        transactionDirection: direction,
        lineItems: { create: items },
      },
      include: { lineItems: true },
    });
    return NextResponse.json({ transaction: created }, { status: 201 });
  } catch (error) {
    if (error instanceof BillError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
