/**
 * Stage B — Presumptive taxation (44AD / 44ADA) vs. actual P&L.
 *
 * For the freelancer / small-business core: compare deemed profit under the
 * presumptive scheme against actual net profit and surface the lower legitimate
 * business income. Eligibility (turnover/receipts caps, cash-receipt %) is
 * enforced from the rate config.
 */

import { resolveRates } from "./rates";

export type PresumptiveScheme = "44AD" | "44ADA";

export interface PresumptiveInput {
  assessmentYear: string;
  scheme: PresumptiveScheme;
  grossReceipts: number;
  /** Portion of receipts received in cash (affects the higher eligibility cap). */
  cashReceipts?: number;
  /** Actual net profit from books (from vendor-pl.ts) for comparison. */
  actualNetProfit?: number;
}

export interface PresumptiveResult {
  scheme: PresumptiveScheme;
  eligible: boolean;
  ineligibleReason: string | null;
  grossReceipts: number;
  deemedProfitRate: number; // effective % applied
  deemedProfit: number;
  actualNetProfit: number | null;
  recommendedBusinessIncome: number;
  recommendation: string;
  warnings: string[];
}

export function computePresumptive(input: PresumptiveInput): PresumptiveResult {
  const cfg = resolveRates(input.assessmentYear).presumptive;
  const warnings: string[] = [];
  const cashReceipts = input.cashReceipts ?? 0;
  const cashPct = input.grossReceipts > 0 ? (cashReceipts / input.grossReceipts) * 100 : 0;
  const lowCash = cashPct <= cfg.cashReceiptsThresholdPercent;

  if (input.scheme === "44ADA") {
    const cap = lowCash ? cfg.s44ADA.receiptsCap : cfg.s44ADA.receiptsCapDefault;
    const eligible = input.grossReceipts <= cap;
    const deemedProfit = Math.round((input.grossReceipts * cfg.s44ADA.rate) / 100);
    const actual = input.actualNetProfit ?? null;
    // 44ADA: you may declare higher than 50% if actual is higher; you may declare
    // lower only with books + audit. Recommend the presumptive floor unless actual
    // is higher (then actual, because you cannot under-declare below books cheaply).
    let recommended = deemedProfit;
    let recommendation = `Declare 50% of receipts = ₹${deemedProfit.toLocaleString("en-IN")} under 44ADA — no books required.`;
    if (actual != null && actual > deemedProfit) {
      recommended = actual;
      recommendation = `Your actual profit ₹${actual.toLocaleString("en-IN")} exceeds the 50% floor — you must declare the higher actual figure.`;
    } else if (actual != null && actual < deemedProfit) {
      recommendation += ` Your actual profit (₹${actual.toLocaleString("en-IN")}) is lower, but declaring below 50% requires audited books u/s 44AB.`;
    }
    if (!eligible) {
      warnings.push(`Receipts ₹${input.grossReceipts.toLocaleString("en-IN")} exceed the 44ADA cap of ₹${cap.toLocaleString("en-IN")}.`);
    }
    return {
      scheme: "44ADA",
      eligible,
      ineligibleReason: eligible ? null : `Gross receipts exceed the 44ADA limit of ₹${cap.toLocaleString("en-IN")} (need cash ≤ 5% for the higher cap).`,
      grossReceipts: input.grossReceipts,
      deemedProfitRate: cfg.s44ADA.rate,
      deemedProfit,
      actualNetProfit: actual,
      recommendedBusinessIncome: recommended,
      recommendation,
      warnings,
    };
  }

  // 44AD (business).
  const cap = lowCash ? cfg.s44AD.turnoverCap : cfg.s44AD.turnoverCapDefault;
  const eligible = input.grossReceipts <= cap;
  // 6% on digital receipts, 8% on cash receipts.
  const digitalReceipts = input.grossReceipts - cashReceipts;
  const deemedProfit = Math.round(
    (digitalReceipts * cfg.s44AD.rateDigital) / 100 + (cashReceipts * cfg.s44AD.rateCash) / 100,
  );
  const effectiveRate = input.grossReceipts > 0 ? (deemedProfit / input.grossReceipts) * 100 : cfg.s44AD.rateDigital;
  const actual = input.actualNetProfit ?? null;
  let recommended = deemedProfit;
  let recommendation = `Declare ₹${deemedProfit.toLocaleString("en-IN")} under 44AD (6% digital / 8% cash) — no books required.`;
  if (actual != null && actual > deemedProfit) {
    recommended = actual;
    recommendation = `Actual profit ₹${actual.toLocaleString("en-IN")} exceeds the presumptive figure — declare the higher actual amount.`;
  } else if (actual != null && actual < deemedProfit) {
    recommendation += ` Declaring below the presumptive rate requires audited books u/s 44AB.`;
  }
  if (!eligible) {
    warnings.push(`Turnover ₹${input.grossReceipts.toLocaleString("en-IN")} exceeds the 44AD cap of ₹${cap.toLocaleString("en-IN")}.`);
  }
  warnings.push(
    "44AD 'no-account case': on the ITR portal, do not leave the balance-sheet liabilities side blank — enter the 'no account case' figures or validation fails.",
  );

  return {
    scheme: "44AD",
    eligible,
    ineligibleReason: eligible ? null : `Turnover exceeds the 44AD limit of ₹${cap.toLocaleString("en-IN")} (need cash ≤ 5% for the higher cap).`,
    grossReceipts: input.grossReceipts,
    deemedProfitRate: round2(effectiveRate),
    deemedProfit,
    actualNetProfit: actual,
    recommendedBusinessIncome: recommended,
    recommendation,
    warnings,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
