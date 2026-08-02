/**
 * Assessment-Year rate registry.
 *
 * Adding a new year = add one file (e.g. ay2027-28.ts) and register it below.
 * The engine NEVER reads a literal rate; it always resolves through here.
 * Unknown AY throws loudly — we never silently compute with the wrong year's law.
 */

import { AY_2026_27 } from "./ay2026-27";

export type Slab = [from: number, to: number, ratePercent: number];
// Local alias; the canonical AgeBracket is exported from ../types.
type AgeBracket = "BELOW_60" | "SENIOR" | "SUPER_SENIOR";

export interface Rebate87A {
  incomeCeiling: number;
  maxRebate: number;
  marginalRelief: boolean;
}

export interface RegimeRates {
  standardDeduction: number;
  slabs?: Slab[];
  slabsByAge?: Record<AgeBracket, Slab[]>;
  basicExemption?: number;
  basicExemptionByAge?: Record<AgeBracket, number>;
  rebate87A: Rebate87A;
  surchargeMaxRate: number;
  allowChapterVIA: boolean;
  allow80CCD2: boolean;
  allowSalaryExemptions: boolean;
  allowSelfOccupiedInterest: boolean;
}

export interface RateConfig {
  assessmentYear: string;
  financialYear: string;
  new: RegimeRates;
  old: RegimeRates;
  surcharge: Slab[];
  capitalGainsSurchargeCap: number;
  cessRate: number;
  specialRates: {
    stcg111A: number;
    ltcg112A: { rate: number; annualExemption: number };
    ltcg112Other: number;
    vda115BBH: number;
  };
  deductionCaps: {
    s80C: number;
    s80CCD1B: number;
    s80CCD2: number;
    s80D: number;
    s80DSeniorParents: number;
    s80E: number;
    s80G: number;
    s80TTA: number;
    s80TTB: number;
    s80EEB: number;
    s80DDB: number;
    s80U: number;
    homeLoanInterestSelfOccupied: number;
    houseLossSetOffCap: number;
  };
  advanceTax: {
    threshold: number;
    installments: [string, string, number][];
    presumptiveSingleInstallmentPercent: number;
  };
  interest: {
    rate234B: number;
    rate234C: number;
    section234BThreshold: number;
  };
  presumptive: {
    s44AD: { rateCash: number; rateDigital: number; turnoverCap: number; turnoverCapNonCash: number; turnoverCapDefault: number };
    s44ADA: { rate: number; receiptsCap: number; receiptsCapDefault: number };
    cashReceiptsThresholdPercent: number;
  };
  notes: string[];
}

const REGISTRY: Record<string, RateConfig> = {
  "2026-27": AY_2026_27,
};

/** The most recent AY we have codified — the default when a caller omits one. */
export const LATEST_AY = "2026-27";

export function resolveRates(assessmentYear: string): RateConfig {
  const cfg = REGISTRY[assessmentYear];
  if (!cfg) {
    throw new Error(
      `No ITR rate config for assessment year "${assessmentYear}". ` +
        `Available: ${Object.keys(REGISTRY).join(", ")}. Add a rates/ file and register it — do not guess rates.`,
    );
  }
  return cfg;
}

export function availableAssessmentYears(): string[] {
  return Object.keys(REGISTRY).sort().reverse();
}

/** FY "2025-26" ↔ AY "2026-27" helpers. */
export function financialYearForAY(assessmentYear: string): string {
  return resolveRates(assessmentYear).financialYear;
}
