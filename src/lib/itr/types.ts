/**
 * ITR module — shared types.
 *
 * Design rule: the engine is deterministic. Every number that can change by
 * Budget/Assessment-Year lives in `rates/`, never inline here or in engine.ts.
 * These types describe the *shape* of a computation, not the rates.
 */

export type Regime = "old" | "new";
export type AgeBracket = "BELOW_60" | "SENIOR" | "SUPER_SENIOR";
export type ResidentialStatus = "RESIDENT" | "RNOR" | "NON_RESIDENT";
export type ITRForm = "ITR-1" | "ITR-2" | "ITR-3" | "ITR-4";
// PresumptiveScheme ("44AD" | "44ADA") is exported from ./presumptive.

/**
 * Income heads, each mapped to its portal Schedule. Amounts are the *pre-tax*
 * figures per head. Special-rate incomes (STCG/LTCG/VDA) are kept SEPARATE from
 * slab income — they are never folded into the slab base. This is the single
 * most important correctness invariant of the engine.
 */
export interface IncomeHeads {
  /** Gross salary before standard deduction / exemptions. Schedule S. */
  salary: number;
  /** HRA + LTA + other salary exemptions (old regime only). Reduces taxable salary. */
  salaryExemptions: number;
  /** Net house-property income. Negative = loss (e.g. self-occupied interest). Schedule HP. */
  housePropertyIncome: number;
  /** Home-loan interest u/s 24(b), self-occupied. Old regime only, capped by rates. Schedule HP. */
  homeLoanInterestSelfOccupied: number;
  /** Net business/professional profit (after presumptive or actual P&L). Schedule BP. */
  businessIncome: number;
  /** Interest, non-special dividends, taxed at slab. Schedule OS. */
  otherIncome: number;
  /** STCG on listed equity, STT paid — special rate u/s 111A. Schedule CG. */
  stcg111A: number;
  /** STCG taxed at normal slab rate (non-111A, e.g. debt/property short-term). Schedule CG. */
  stcgNormal: number;
  /** LTCG on listed equity, STT paid — u/s 112A. GROSS, before the annual exemption. Schedule CG. */
  ltcg112A: number;
  /** LTCG other (property/unlisted) — u/s 112. Schedule CG. */
  ltcg112Other: number;
  /** Virtual Digital Assets (crypto/NFT) — flat rate u/s 115BBH, no set-off. Schedule VDA. */
  vda: number;
}

/**
 * Chapter VI-A + salary/HP deductions. Caps are applied by the engine from
 * the rate config — callers pass the *claimed* amount, engine enforces the cap.
 */
export interface Deductions {
  s80C: number;
  s80CCD1B: number; // additional NPS (self)
  s80CCD2: number; // employer NPS — allowed in BOTH regimes
  s80D: number;
  s80DSeniorParents: number;
  s80E: number; // education loan interest — no cap
  s80G: number; // donations (assumed net of qualifying-limit computation by caller)
  s80TTA: number; // savings interest (below 60)
  s80TTB: number; // interest (senior)
  s80EEB: number; // EV loan interest
  s80DDB: number; // specified illness
  s80U: number; // self disability
  otherChapterVIA: number; // escape hatch for sections not enumerated
}

export interface PrepaidTaxes {
  tds: number;
  tcs: number;
  advanceTaxPaid: number;
  selfAssessmentPaid: number;
  /** Optional per-installment advance-tax paid, for exact 234C. [Q1,Q2,Q3,Q4] cumulative. */
  advanceTaxInstallments?: [number, number, number, number];
}

export interface ITRInput {
  assessmentYear: string; // e.g. "2026-27"
  residentialStatus: ResidentialStatus;
  ageBracket: AgeBracket;
  income: IncomeHeads;
  deductions: Deductions;
  prepaid: PrepaidTaxes;
  /**
   * Whether the filer has business income AND missed the Form 10-IEA opt-out
   * before the due date — locks them into the new regime (cannot use old).
   */
  lockedToNewRegime?: boolean;
  /**
   * Compute 234B/234C interest. Only true when filing for a completed year with
   * a shortfall — never for prospective planning (would show interest not yet due).
   */
  computeInterest?: boolean;
  /** Months of 234B delay (default derived from AY if omitted). */
  interest234BMonths?: number;
}

/** Full per-regime breakdown. Every intermediate is exposed for the worksheet. */
export interface RegimeResult {
  regime: Regime;
  applicable: boolean; // false if regime is locked out (e.g. old when locked to new)

  grossTotalIncome: number; // sum of all heads incl. special
  slabIncomeBeforeDeductions: number; // normal income only (excl. special)
  standardDeduction: number;
  chapterVIADeductions: number;
  totalDeductions: number;
  taxableSlabIncome: number; // rounded per 288A
  specialIncome: {
    stcg111A: number;
    stcgNormal: number; // note: taxed within slab, shown for transparency
    ltcg112A: number; // gross
    ltcg112AExempt: number; // annual exemption applied
    ltcg112ATaxable: number;
    ltcg112Other: number;
    vda: number;
  };
  basicExemptionAdjustedAgainstGains: number; // resident-only benefit used

  slabTax: number; // tax on normal slab income
  specialRateTax: number; // tax on 111A + 112A + 112 + VDA
  taxOnSpecialBreakdown: { stcg111A: number; ltcg112A: number; ltcg112Other: number; vda: number };
  taxBeforeRebate: number;
  rebate87A: number;
  marginalReliefRebate: number;
  taxAfterRebate: number;
  surcharge: number;
  marginalReliefSurcharge: number;
  cess: number;
  totalTaxLiability: number; // rounded per 288B

  interest234B: number;
  interest234C: number;
  totalWithInterest: number;

  prepaidTotal: number;
  balanceDue: number;
  refund: number;

  assumptions: string[]; // human-readable notes surfaced to the user/worksheet
}

export interface ITRComputationResult {
  assessmentYear: string;
  financialYear: string;
  oldRegime: RegimeResult;
  newRegime: RegimeResult;
  recommended: Regime;
  recommendedReason: string;
  savingsVsOther: number; // ₹ saved by choosing recommended over the other
}
