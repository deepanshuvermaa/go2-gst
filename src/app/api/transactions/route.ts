import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isDocumentPath } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const url = req.nextUrl;
  const month = url.searchParams.get("month") ? parseInt(url.searchParams.get("month")!) : undefined;
  const year = url.searchParams.get("year") ? parseInt(url.searchParams.get("year")!) : undefined;
  const page = parseInt(url.searchParams.get("page") || "1");
  const limit = parseInt(url.searchParams.get("limit") || "20");
  const state = url.searchParams.get("state");
  const supplyType = url.searchParams.get("supplyType");
  const productType = url.searchParams.get("productType"); // GOODS | SERVICES
  const direction = url.searchParams.get("direction"); // INCOME | EXPENSE
  const vendorGstin = url.searchParams.get("vendorGstin");

  const where: any = { userId: user.id };

  if (month && year) {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);
    where.invoiceDate = { gte: start, lte: end };
  }
  if (state) where.sellerState = state;
  if (supplyType) where.supplyType = supplyType;
  if (direction) where.transactionDirection = direction;
  if (vendorGstin) where.sellerGstin = vendorGstin;
  if (productType) where.lineItems = { some: { productType } };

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

  // Summary aggregation
  const summary = await db.transaction.aggregate({
    where: { userId: user.id },
    _sum: { grandTotal: true, totalCgst: true, totalSgst: true, totalIgst: true },
    _count: true,
  });

  const totalGST = Number(summary._sum.totalCgst || 0) + Number(summary._sum.totalSgst || 0) + Number(summary._sum.totalIgst || 0);
  const itcCount = await db.transaction.count({ where: { userId: user.id, itcEligible: true } });
  const itcSum = await db.transaction.aggregate({
    where: { userId: user.id, itcEligible: true },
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
