import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { financialYearKey, type ReconDocument, type reconcileStatement } from "./gstr2b";

type Report = ReturnType<typeof reconcileStatement>;
type Watch = Pick<ReconDocument, "gstin" | "reference" | "date" | "kind" | "amounts">;

function key(document: Watch) {
  return JSON.stringify([document.gstin, document.reference, document.kind, financialYearKey(document.date)]);
}

function matches(document: Watch, confirmed: ReconDocument) {
  return document.date === confirmed.date &&
    confirmed.amounts.taxable === document.amounts.taxable &&
    confirmed.amounts.igst === document.amounts.igst &&
    confirmed.amounts.cgst === document.amounts.cgst &&
    confirmed.amounts.sgst === document.amounts.sgst &&
    confirmed.amounts.cess === document.amounts.cess;
}

export async function prepareVendorFollowUps(tx: Pick<Prisma.TransactionClient, "vendorFollowUp">, userId: string, report: Report, suppliers: string[]) {
  const bySupplier = new Map<string, Watch[]>(suppliers.map((gstin) => [gstin, []]));
  for (const row of report.rows) {
    const book = row.books[0];
    if (!book || !row.estimatedExposure) continue;
    const documents = bySupplier.get(book.gstin);
    if (!documents || documents.length >= 25) continue;
    const { gstin, reference, date, kind, amounts } = book;
    documents.push({ gstin, reference, date, kind, amounts });
  }
  const scope = { userId, buyerGstin: report.gstin, period: report.period };
  const drafts = Array.from(bySupplier).flatMap(([supplierGstin, documents]) => {
    if (!documents.length) return [];
    const message = [
      "Hello, we are reconciling our purchase records with Form GSTR-2B.",
      `Could you check the reporting of these documents for our GSTIN ${report.gstin}?`,
      "",
      ...documents.map((document) => `• ${document.reference} (${document.date})`),
      "",
      "Please confirm if the details need correction or when they are expected to appear. Thank you.",
    ].join("\n");
    return [{ ...scope, supplierGstin, message, documents }];
  });
  if (drafts.length === 0) return [];
  await tx.vendorFollowUp.createMany({ data: drafts, skipDuplicates: true });
  return tx.vendorFollowUp.findMany({
    where: { ...scope, supplierGstin: { in: drafts.map(({ supplierGstin }) => supplierGstin) } },
    select: { id: true, supplierGstin: true, message: true, status: true },
    orderBy: { supplierGstin: "asc" },
  });
}

export function listVendorFollowUps(userId: string, buyerGstin: string) {
  return db.vendorFollowUp.findMany({
    where: { userId, buyerGstin }, orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, supplierGstin: true, period: true, status: true, message: true, sentAt: true, resolvedAt: true },
  });
}

export async function markVendorFollowUpSent(id: string, userId: string, buyerGstin: string) {
  await db.vendorFollowUp.updateMany({
    where: { id, userId, buyerGstin, status: "DRAFT" }, data: { status: "SENT", sentAt: new Date() },
  });
  return !!await db.vendorFollowUp.findFirst({ where: { id, userId, buyerGstin, status: "SENT" }, select: { id: true } });
}

export async function resolveVendorFollowUps(tx: Prisma.TransactionClient, userId: string, report: Report) {
  if (report.excluded.length) return;
  const confirmed = new Map(report.rows.flatMap((row) => {
    const portal = row.statement[0];
    return row.status === "matched" && portal?.eligible === true && !portal.reverseCharge
      ? [[key(portal), portal] as const]
      : [];
  }));
  if (!confirmed.size) return;
  const open = await tx.vendorFollowUp.findMany({
    where: {
      userId, buyerGstin: report.gstin, period: { lte: report.period }, status: { in: ["DRAFT", "SENT"] },
    },
    select: { id: true, documents: true },
  });
  const resolved = open.filter(({ documents: saved }) => {
    const documents = saved as Watch[];
    return documents.length && documents.every((doc) => {
      const portal = confirmed.get(key(doc));
      return portal && matches(doc, portal);
    });
  }).map(({ id }) => id);
  if (resolved.length) {
    await tx.vendorFollowUp.updateMany({
      where: { id: { in: resolved } }, data: { status: "RESOLVED", resolvedAt: new Date() },
    });
  }
}
