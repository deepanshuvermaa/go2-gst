import type { Organization, Prisma } from "@prisma/client";
import { STATE_CODES, validateGSTIN } from "./validate";

type Party = { name: string; address: string; gstin: string | null; stateCode: string };
type Context = { seller: Party; buyer: Party; sac: string; taxRateBps: number };

function validParty(value: Partial<Party> | undefined, gstinRequired: boolean): value is Party {
  return !!value && typeof value.name === "string" && !!value.name.trim() &&
    typeof value.address === "string" && !!value.address.trim() &&
    typeof value.stateCode === "string" && Object.hasOwn(STATE_CODES, value.stateCode) &&
    (value.gstin == null
      ? !gstinRequired
      : typeof value.gstin === "string" && value.gstin.startsWith(value.stateCode) && validateGSTIN(value.gstin).valid);
}

export function getInvoiceContext(profile: Organization | null): Context | null {
  let issuer;
  try {
    issuer = JSON.parse(process.env.GO2GST_GST_ISSUER ?? "null");
  } catch {
    return null;
  }
  if (!validParty(issuer, true)) return null;
  const { sac, taxRateBps } = issuer as Party & { sac?: unknown; taxRateBps?: unknown };
  if (typeof sac !== "string" || !/^\d{6}$/.test(sac) || typeof taxRateBps !== "number" ||
      !Number.isInteger(taxRateBps) || taxRateBps <= 0 || taxRateBps > 10000) return null;
  const buyer = profile?.address?.trim() ? {
    name: profile.name,
    address: [profile.address, profile.city, profile.state, profile.pincode].filter(Boolean).join(", "),
    gstin: profile.gstin || null,
    stateCode: profile.stateCode || "",
  } : null;
  if (!buyer || !validParty(buyer, false)) return null;
  const { name, address, gstin, stateCode } = issuer;
  return { seller: { name, address, gstin, stateCode }, buyer, sac, taxRateBps };
}

export function financialYear(issuedAt: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "numeric", timeZone: "Asia/Kolkata" }).formatToParts(issuedAt);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const start = month >= 4 ? year : year - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

export function invoiceAmounts(totalPaise: number, context: Context) {
  const { taxRateBps, seller, buyer } = context;
  const taxable = Math.round(totalPaise * 10000 / (10000 + taxRateBps));
  const tax = totalPaise - taxable;
  if (seller.stateCode !== buyer.stateCode) return { taxable, igst: tax, cgst: 0, sgst: 0 };
  const cgst = Math.floor(tax / 2);
  return { taxable, igst: 0, cgst, sgst: tax - cgst };
}

export async function issueBillingInvoice(tx: Prisma.TransactionClient, input: {
  paymentId: string; userId: string; issuedAt: Date; totalPaise: number; context: Context;
}) {
  const existing = await tx.billingInvoice.findUnique({ where: { paymentId: input.paymentId } });
  if (existing) return false;
  const year = financialYear(input.issuedAt);
  const counters = await tx.$queryRaw<{ lastNumber: number }[]>`
    INSERT INTO "BillingInvoiceSequence" ("financialYear", "lastNumber")
    VALUES (${year}, 1)
    ON CONFLICT ("financialYear") DO UPDATE SET "lastNumber" = "BillingInvoiceSequence"."lastNumber" + 1
    RETURNING "lastNumber"
  `;
  if (counters[0].lastNumber > 999999) throw new Error("Invoice serial exhausted");
  await tx.billingInvoice.create({
    data: {
      paymentId: input.paymentId,
      userId: input.userId,
      number: `G2/${year}/${String(counters[0].lastNumber).padStart(6, "0")}`,
      issuedAt: input.issuedAt,
      totalPaise: input.totalPaise,
      snapshot: { ...input.context, amounts: invoiceAmounts(input.totalPaise, input.context) },
    },
  });
  return true;
}

function escape(value: string | null) {
  return (value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function renderBillingInvoice(invoice: { number: string; issuedAt: Date; totalPaise: number; snapshot: Prisma.JsonValue }) {
  const { seller, buyer, sac, taxRateBps, amounts } = invoice.snapshot as Context & { amounts: ReturnType<typeof invoiceAmounts> };
  const amount = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(invoice.issuedAt);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Tax invoice ${escape(invoice.number)}</title>
<style>body{font:16px system-ui;max-width:44rem;margin:3rem auto;padding:0 1rem}dl{display:grid;grid-template-columns:1fr auto;gap:0.5rem}dd{text-align:right}address{font-style:normal}</style>
<h1>Tax invoice</h1><p>${escape(invoice.number)} · ${date}</p>
<h2>Supplier</h2><address>${escape(seller.name)}<br>${escape(seller.address)}<br>GSTIN ${escape(seller.gstin)}</address>
<h2>Recipient</h2><address>${escape(buyer.name)}<br>${escape(buyer.address)}${buyer.gstin ? `<br>GSTIN ${escape(buyer.gstin)}` : ""}</address>
<p>Place of supply ${escape(STATE_CODES[buyer.stateCode])} (${escape(buyer.stateCode)})</p>
<p>Go2GST Pro subscription · SAC ${escape(sac)} · GST ${taxRateBps / 100}% · Reverse charge No</p>
<dl><dt>Taxable value</dt><dd>${amount(amounts.taxable)}</dd>
${amounts.igst ? `<dt>IGST</dt><dd>${amount(amounts.igst)}</dd>` : `<dt>CGST</dt><dd>${amount(amounts.cgst)}</dd><dt>SGST</dt><dd>${amount(amounts.sgst)}</dd>`}
<dt>Total paid</dt><dd>${amount(invoice.totalPaise)}</dd></dl></html>`;
}
