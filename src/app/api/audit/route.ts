import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { booksShield } from "@/lib/tax-rules";

interface AuditIssue {
  severity: "error" | "warning" | "info";
  type: string;
  message: string;
  transactionId?: string;
  vendorName?: string;
  invoiceNumber?: string;
  amount?: number;
}

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const transactions = await db.transaction.findMany({
    where: { userId: user.id },
    include: { lineItems: true },
    orderBy: { invoiceDate: "desc" },
  });

  const issues: AuditIssue[] = [];

  let totalIncome = 0;
  let totalExpense = 0;
  let totalITCEligible = 0;
  let totalTaxPaid = 0;

  // Invoice dedup: "gstin:invoiceNumber" -> [txIds]
  const invoiceKeys = new Map<string, string[]>();

  // Vendor spend tracker for revenue reconciliation
  const vendorSpend = new Map<string, { name: string; total: number; count: number }>();

  for (const tx of transactions) {
    const grandTotal = Number(tx.grandTotal || 0);
    const cgst = Number(tx.totalCgst || 0);
    const sgst = Number(tx.totalSgst || 0);
    const igst = Number(tx.totalIgst || 0);
    const totalTax = cgst + sgst + igst;
    const subtotal = Number(tx.subtotal || 0);

    if (tx.transactionDirection === "INCOME") totalIncome += grandTotal;
    else totalExpense += grandTotal;

    if (tx.itcEligible) totalITCEligible += totalTax;
    totalTaxPaid += totalTax;

    // Track vendor spend
    const vKey = tx.sellerGstin || tx.sellerName || "unknown";
    if (!vendorSpend.has(vKey)) {
      vendorSpend.set(vKey, { name: tx.sellerName || tx.sellerGstin || "Unknown", total: 0, count: 0 });
    }
    const vs = vendorSpend.get(vKey)!;
    vs.total += grandTotal;
    vs.count++;

    // ── Check 1: Tax arithmetic ──
    if (subtotal > 0 && totalTax > 0 && grandTotal > 0) {
      const expected = subtotal + totalTax;
      const diff = Math.abs(expected - grandTotal);
      if (diff > 2) {
        issues.push({
          severity: "error",
          type: "math_mismatch",
          message: `Tax arithmetic error: ₹${subtotal.toFixed(0)} + ₹${totalTax.toFixed(0)} tax ≠ ₹${grandTotal.toFixed(0)} total (diff ₹${diff.toFixed(0)})`,
          transactionId: tx.id,
          vendorName: tx.sellerName || undefined,
          invoiceNumber: tx.invoiceNumber || undefined,
          amount: grandTotal,
        });
      }
    }

    // ── Check 2: Supply type vs tax type consistency ──
    if (tx.sellerStateCode && tx.buyerStateCode) {
      const isInterState = tx.sellerStateCode !== tx.buyerStateCode;
      if (isInterState && cgst > 0 && igst === 0) {
        issues.push({
          severity: "error",
          type: "supply_type_mismatch",
          message: `Inter-state supply (${tx.sellerStateCode}→${tx.buyerStateCode}) must use IGST, not CGST/SGST`,
          transactionId: tx.id,
          vendorName: tx.sellerName || undefined,
          invoiceNumber: tx.invoiceNumber || undefined,
          amount: grandTotal,
        });
      }
      if (!isInterState && igst > 0 && cgst === 0) {
        issues.push({
          severity: "error",
          type: "supply_type_mismatch",
          message: `Intra-state supply (${tx.sellerStateCode}) must use CGST/SGST, not IGST`,
          transactionId: tx.id,
          vendorName: tx.sellerName || undefined,
          invoiceNumber: tx.invoiceNumber || undefined,
          amount: grandTotal,
        });
      }
    }

    // ── Check 3: Invalid GSTIN format ──
    if (tx.sellerGstin && tx.sellerGstinValid === false) {
      issues.push({
        severity: "warning",
        type: "invalid_gstin",
        message: `Invalid GSTIN: ${tx.sellerGstin} (${tx.sellerName || "unknown vendor"})`,
        transactionId: tx.id,
        vendorName: tx.sellerName || undefined,
        invoiceNumber: tx.invoiceNumber || undefined,
        amount: grandTotal,
      });
    }

    // ── Check 4: ITC eligible but no GSTIN ──
    if (!tx.sellerGstin && tx.itcEligible && totalTax > 0) {
      issues.push({
        severity: "warning",
        type: "itc_no_gstin",
        message: `ITC marked eligible but no GSTIN (${tx.sellerName || "unknown vendor"}) — ITC claim will fail`,
        transactionId: tx.id,
        vendorName: tx.sellerName || undefined,
        invoiceNumber: tx.invoiceNumber || undefined,
        amount: totalTax,
      });
    }

    // ── Check 5: Duplicate invoice ──
    if (tx.sellerGstin && tx.invoiceNumber) {
      const key = `${tx.sellerGstin}::${tx.invoiceNumber}`;
      if (!invoiceKeys.has(key)) invoiceKeys.set(key, []);
      invoiceKeys.get(key)!.push(tx.id);
    }

    // ── Check 6: Large bill without line items ──
    if (grandTotal > 10000 && tx.lineItems.length === 0) {
      issues.push({
        severity: "info",
        type: "no_line_items",
        message: `Bill of ₹${grandTotal.toLocaleString("en-IN")} has no line items — HSN/SAC data missing`,
        transactionId: tx.id,
        vendorName: tx.sellerName || undefined,
        invoiceNumber: tx.invoiceNumber || undefined,
        amount: grandTotal,
      });
    }

    // ── Check 7: Line item totals vs header total ──
    if (tx.lineItems.length > 0) {
      const liTotal = tx.lineItems.reduce((s, li) => s + Number(li.lineTotal || 0), 0);
      if (liTotal > 1 && grandTotal > 1 && Math.abs(liTotal - grandTotal) > 2) {
        issues.push({
          severity: "warning",
          type: "line_item_total_mismatch",
          message: `Line items sum ₹${liTotal.toFixed(0)} ≠ header total ₹${grandTotal.toFixed(0)} (diff ₹${Math.abs(liTotal - grandTotal).toFixed(0)})`,
          transactionId: tx.id,
          vendorName: tx.sellerName || undefined,
          invoiceNumber: tx.invoiceNumber || undefined,
          amount: grandTotal,
        });
      }
    }

    // ── Check 8: Missing invoice date ──
    if (!tx.invoiceDate) {
      issues.push({
        severity: "info",
        type: "missing_date",
        message: `Invoice date missing (${tx.sellerName || "unknown"}, invoice ${tx.invoiceNumber || "no #"})`,
        transactionId: tx.id,
        vendorName: tx.sellerName || undefined,
        invoiceNumber: tx.invoiceNumber || undefined,
        amount: grandTotal,
      });
    }

    // ── Check 9: Zero-value transaction ──
    if (grandTotal === 0 && tx.documentType === "TAX_INVOICE") {
      issues.push({
        severity: "info",
        type: "zero_amount",
        message: `Tax invoice with ₹0 grand total (${tx.sellerName || "unknown"})`,
        transactionId: tx.id,
        vendorName: tx.sellerName || undefined,
        invoiceNumber: tx.invoiceNumber || undefined,
        amount: 0,
      });
    }

    // ── Check 10: Blocked ITC but marked eligible ──
    if (tx.itcBlockedReason && tx.itcEligible) {
      issues.push({
        severity: "warning",
        type: "itc_conflict",
        message: `ITC marked eligible but blocked reason recorded: "${tx.itcBlockedReason}"`,
        transactionId: tx.id,
        vendorName: tx.sellerName || undefined,
        invoiceNumber: tx.invoiceNumber || undefined,
        amount: totalTax,
      });
    }
  }

  // ── Check: Duplicate invoices (post-loop) ──
  for (const [key, txIds] of invoiceKeys) {
    if (txIds.length > 1) {
      const [gstin, invoiceNumber] = key.split("::");
      issues.push({
        severity: "error",
        type: "duplicate_invoice",
        message: `Duplicate invoice "${invoiceNumber}" from ${gstin} appears ${txIds.length}×`,
        invoiceNumber,
      });
    }
  }

  // ── Month-wise breakdown ──
  const monthlyMap = new Map<string, { income: number; expense: number; tax: number; itc: number; count: number }>();
  for (const tx of transactions) {
    if (!tx.invoiceDate) continue;
    const d = new Date(tx.invoiceDate);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!monthlyMap.has(key)) monthlyMap.set(key, { income: 0, expense: 0, tax: 0, itc: 0, count: 0 });
    const m = monthlyMap.get(key)!;
    const gt = Number(tx.grandTotal || 0);
    const tax = Number(tx.totalCgst || 0) + Number(tx.totalSgst || 0) + Number(tx.totalIgst || 0);
    if (tx.transactionDirection === "INCOME") m.income += gt;
    else m.expense += gt;
    m.tax += tax;
    if (tx.itcEligible) m.itc += tax;
    m.count++;
  }

  const monthly = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, data]) => ({ month, ...data }));

  // ── Top vendors by spend ──
  const topVendors = Array.from(vendorSpend.entries())
    .map(([key, v]) => ({ gstin: key, ...v }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const healthScore = Math.max(0, Math.min(100, 100 - errors * 12 - warnings * 5));

  return NextResponse.json({
    summary: {
      totalTransactions: transactions.length,
      totalIncome,
      totalExpense,
      totalTaxPaid,
      totalITCEligible,
      netTaxLiability: totalTaxPaid - totalITCEligible,
      healthScore,
      issueCount: { errors, warnings, info: issues.filter((i) => i.severity === "info").length },
    },
    shield: booksShield({ eligibleItc: totalITCEligible, matchedItc: null, lateFeePaid: 0, healthScore }),
    issues,
    monthly,
    topVendors,
  });
}
