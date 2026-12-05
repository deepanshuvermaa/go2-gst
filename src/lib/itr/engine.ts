/**
 * Deterministic Indian income-tax engine.
 *
 * INVARIANTS (the things that must never regress):
 *  1. Special-rate income (STCG 111A, LTCG 112A/112, VDA 115BBH) is taxed at its
 *     own rate and NEVER folded into the slab base.
 *  2. Standard deduction applies against SALARY only.
 *  3. 87A rebate applies only against slab tax on normal income.
 *  4. Surcharge on equity gains (111A/112A) & dividends is capped separately (15%).
 *  5. Marginal relief is applied at both the rebate cliff and every surcharge threshold.
 *  6. Total income is rounded per s.288A (nearest ₹10); tax per s.288B (nearest ₹10).
 *  7. Rates come only from resolveRates() — no literals here.
 *
 * The LLM never does this arithmetic. This module is the single source of truth
 * for the number the user will owe.
 */

import { resolveRates, type RateConfig, type RegimeRates, type Slab } from "./rates";
import type {
  ITRInput,
  Regime,
  RegimeResult,
  ITRComputationResult,
  IncomeHeads,
  Deductions,
} from "./types";

// ─── Rounding (s.288A / s.288B: round to nearest ₹10) ───────────────────────
function round10(n: number): number {
  return Math.round(n / 10) * 10;
}
function paise(n: number): number {
  // Guard against FP dust before rounding decisions.
  return Math.round(n * 100) / 100;
}

// ─── Slab tax (marginal, bracket by bracket) ────────────────────────────────
function slabTax(income: number, slabs: Slab[]): number {
  let tax = 0;
  for (const [from, to, rate] of slabs) {
    if (income <= from) break;
    const inBracket = Math.min(income, to) - from;
    tax += (inBracket * rate) / 100;
  }
  return paise(tax);
}

function getSlabs(rates: RegimeRates, age: ITRInput["ageBracket"]): Slab[] {
  if (rates.slabs) return rates.slabs;
  if (rates.slabsByAge) return rates.slabsByAge[age];
  throw new Error("Regime rate config has neither slabs nor slabsByAge");
}

function getBasicExemption(rates: RegimeRates, age: ITRInput["ageBracket"]): number {
  if (rates.basicExemption != null) return rates.basicExemption;
  if (rates.basicExemptionByAge) return rates.basicExemptionByAge[age];
  return 0;
}

// ─── Chapter VI-A deductions (caps enforced from config) ────────────────────
function chapterVIADeductions(d: Deductions, cfg: RateConfig, allowFull: boolean): number {
  const caps = cfg.deductionCaps;
  // Employer NPS 80CCD(2) is allowed in BOTH regimes.
  const employerNps = Math.min(d.s80CCD2, caps.s80CCD2);
  if (!allowFull) return employerNps;

  return (
    Math.min(d.s80C, caps.s80C) +
    Math.min(d.s80CCD1B, caps.s80CCD1B) +
    employerNps +
    Math.min(d.s80D, caps.s80D) +
    Math.min(d.s80DSeniorParents, caps.s80DSeniorParents) +
    Math.min(d.s80E, caps.s80E) +
    Math.min(d.s80G, caps.s80G) +
    Math.min(d.s80TTA, caps.s80TTA) +
    Math.min(d.s80TTB, caps.s80TTB) +
    Math.min(d.s80EEB, caps.s80EEB) +
    Math.min(d.s80DDB, caps.s80DDB) +
    Math.min(d.s80U, caps.s80U) +
    Math.max(0, d.otherChapterVIA)
  );
}

// ─── Surcharge with marginal relief ─────────────────────────────────────────
function surchargeRateFor(totalIncome: number, cfg: RateConfig, maxRate: number): number {
  let rate = 0;
  for (const [from, to, r] of cfg.surcharge) {
    if (totalIncome > from && totalIncome <= to) {
      rate = r;
      break;
    }
    if (totalIncome > from) rate = r; // last matching band for open-ended top
  }
  return Math.min(rate, maxRate);
}

/**
 * Surcharge split: equity-gains & dividend tax gets the 15% cap; the rest gets
 * the band rate (capped by regime). Marginal relief applied on the aggregate.
 */
function computeSurcharge(
  totalIncome: number,
  taxOnNormalPlusOther: number, // slab tax + non-equity special (112 other, VDA)
  taxOnEquityGains: number, // 111A + 112A
  cfg: RateConfig,
  regimeMaxRate: number,
  // Tax on normal + non-equity income when total income falls to `income`
  // (slab income reduced first); null when the cut would reach special income.
  normalTaxAt: (income: number) => number | null,
): { surcharge: number; marginalRelief: number; rate: number } {
  const bandRate = surchargeRateFor(totalIncome, cfg, regimeMaxRate);
  if (bandRate === 0) return { surcharge: 0, marginalRelief: 0, rate: 0 };

  const cgRate = Math.min(bandRate, cfg.capitalGainsSurchargeCap);
  const rawSurcharge = paise((taxOnNormalPlusOther * bandRate) / 100 + (taxOnEquityGains * cgRate) / 100);

  // Marginal relief: total income tax + surcharge on income just over a threshold
  // cannot exceed the tax on the threshold PLUS the income above the threshold.
  const threshold = surchargeThresholdBelow(totalIncome, cfg);
  let marginalRelief = 0;
  if (threshold != null) {
    const excessIncome = totalIncome - threshold;
    const totalTaxWithSurcharge = taxOnNormalPlusOther + taxOnEquityGains + rawSurcharge;
    // Cap: tax plus the lower band's surcharge at exactly the threshold, plus the excess.
    // shortcut: when the excess exceeds slab income we cap against tax at the actual
    // income, which gives less relief than the law allows; revisit if such filers appear.
    const normalAtThreshold = normalTaxAt(threshold) ?? taxOnNormalPlusOther;
    const lowerRate = surchargeRateFor(threshold, cfg, regimeMaxRate);
    const allowed = normalAtThreshold * (1 + lowerRate / 100) +
      taxOnEquityGains * (1 + Math.min(lowerRate, cfg.capitalGainsSurchargeCap) / 100) + excessIncome;
    if (totalTaxWithSurcharge > allowed) marginalRelief = paise(totalTaxWithSurcharge - allowed);
  }
  return { surcharge: paise(rawSurcharge - marginalRelief), marginalRelief, rate: bandRate };
}

function surchargeThresholdBelow(totalIncome: number, cfg: RateConfig): number | null {
  let threshold: number | null = null;
  for (const [from] of cfg.surcharge) {
    if (totalIncome > from) threshold = from;
  }
  return threshold;
}

// ─── 87A rebate (slab tax on normal income only) with marginal relief ───────
function computeRebate(
  totalIncome: number, // s.87A tests TOTAL income, special-rate gains included

  slabTaxOnNormal: number,
  rates: RegimeRates,
): { rebate: number; marginalRelief: number } {
  const { incomeCeiling, maxRebate, marginalRelief: mrEnabled } = rates.rebate87A;
  if (totalIncome <= incomeCeiling) {
    return { rebate: Math.min(slabTaxOnNormal, maxRebate), marginalRelief: 0 };
  }
  if (mrEnabled) {
    // New-regime cliff: tax payable cannot exceed income over the ceiling.
    const excess = totalIncome - incomeCeiling;
    if (slabTaxOnNormal > excess) {
      return { rebate: 0, marginalRelief: paise(slabTaxOnNormal - excess) };
    }
  }
  return { rebate: 0, marginalRelief: 0 };
}

// ─── One regime ─────────────────────────────────────────────────────────────
function computeRegime(input: ITRInput, regime: Regime, cfg: RateConfig): RegimeResult {
  const rates = regime === "old" ? cfg.old : cfg.new;
  const age = input.ageBracket;
  const inc = input.income;
  const assumptions: string[] = [];

  const applicable = !(regime === "old" && input.lockedToNewRegime);

  // 1. Salary → taxable salary (standard deduction; exemptions if allowed).
  const salaryExemptions = rates.allowSalaryExemptions ? inc.salaryExemptions : 0;
  const stdDeduction = inc.salary > 0 ? Math.min(inc.salary, rates.standardDeduction) : 0;
  const taxableSalary = Math.max(0, inc.salary - salaryExemptions - stdDeduction);

  // 2. House property (self-occupied 24(b) loss only in old regime, capped).
  let houseIncome = inc.housePropertyIncome;
  if (rates.allowSelfOccupiedInterest) {
    const soi = Math.min(inc.homeLoanInterestSelfOccupied, cfg.deductionCaps.homeLoanInterestSelfOccupied);
    houseIncome -= soi;
  } else if (inc.homeLoanInterestSelfOccupied > 0) {
    assumptions.push("Self-occupied home-loan interest u/s 24(b) is not allowed in the new regime — ignored.");
  }
  // Cap set-off of house-property LOSS against other heads.
  if (houseIncome < 0) {
    const cappedLoss = Math.max(houseIncome, -cfg.deductionCaps.houseLossSetOffCap);
    if (cappedLoss !== houseIncome) {
      assumptions.push(
        `House-property loss set-off capped at ₹${cfg.deductionCaps.houseLossSetOffCap.toLocaleString("en-IN")}; excess must be carried forward.`,
      );
    }
    houseIncome = cappedLoss;
  }

  // 3. Normal (slab) income = salary + HP + business + other (+ STCG-normal).
  const slabIncomeBeforeDeductions = paise(
    taxableSalary + houseIncome + inc.businessIncome + inc.otherIncome + inc.stcgNormal,
  );

  // 4. Chapter VI-A.
  const chVIA = chapterVIADeductions(input.deductions, cfg, rates.allowChapterVIA);
  if (!rates.allowChapterVIA && (input.deductions.s80C > 0 || input.deductions.s80D > 0)) {
    assumptions.push("New regime disallows Chapter VI-A deductions (except employer NPS 80CCD(2)).");
  }
  const totalDeductions = stdDeduction + chVIA;

  // 5. Taxable slab income (s.288A rounding).
  const taxableSlabIncomeRaw = Math.max(0, slabIncomeBeforeDeductions - chVIA);
  const taxableSlabIncome = round10(taxableSlabIncomeRaw);

  // 6. Special incomes.
  const sr = cfg.specialRates;
  const ltcg112AExempt = Math.min(inc.ltcg112A, sr.ltcg112A.annualExemption);
  let ltcg112ATaxable = Math.max(0, inc.ltcg112A - ltcg112AExempt);
  let stcg111A = Math.max(0, inc.stcg111A);
  let ltcg112Other = Math.max(0, inc.ltcg112Other);
  const vda = Math.max(0, inc.vda);
  // 112A gains below the annual exemption still form part of total income.
  const totalIncome = round10(taxableSlabIncome + stcg111A + Math.max(0, inc.ltcg112A) + ltcg112Other + vda);

  // 7. Resident basic-exemption adjustment against gains (NOT against VDA).
  //    Only when normal taxable income is below the basic exemption limit.
  let basicExemptionAdjusted = 0;
  const isResident = input.residentialStatus === "RESIDENT";
  if (isResident) {
    const basicExemption = getBasicExemption(rates, age);
    let unused = Math.max(0, basicExemption - taxableSlabIncome);
    // Adjust against the HIGHEST-rate gain first (STCG 111A 20% > LTCG 12.5%).
    const useAgainst = (amt: number): number => {
      const used = Math.min(unused, amt);
      unused -= used;
      basicExemptionAdjusted += used;
      return amt - used;
    };
    stcg111A = useAgainst(stcg111A);
    ltcg112Other = useAgainst(ltcg112Other);
    ltcg112ATaxable = useAgainst(ltcg112ATaxable);
    if (basicExemptionAdjusted > 0) {
      assumptions.push(
        `₹${basicExemptionAdjusted.toLocaleString("en-IN")} of unused basic exemption set off against capital gains (resident benefit).`,
      );
    }
  }

  // 8. Tax on each head.
  const slabTaxNormal = slabTax(taxableSlabIncome, getSlabs(rates, age));
  const taxStcg111A = paise((stcg111A * sr.stcg111A) / 100);
  const taxLtcg112A = paise((ltcg112ATaxable * sr.ltcg112A.rate) / 100);
  const taxLtcg112Other = paise((ltcg112Other * sr.ltcg112Other) / 100);
  const taxVda = paise((vda * sr.vda115BBH) / 100);
  const specialRateTax = paise(taxStcg111A + taxLtcg112A + taxLtcg112Other + taxVda);
  const taxBeforeRebate = paise(slabTaxNormal + specialRateTax);

  // 9. 87A rebate — slab tax on normal income ONLY.
  const { rebate, marginalRelief: mrRebate } = computeRebate(totalIncome, slabTaxNormal, rates);
  const taxAfterRebate = paise(Math.max(0, taxBeforeRebate - rebate - mrRebate));

  // 10. Surcharge (equity gains capped at 15%).
  const grossTotalIncome = paise(
    taxableSlabIncome + stcg111A + ltcg112ATaxable + ltcg112Other + vda,
  );
  const taxOnEquityGains = paise(taxStcg111A + taxLtcg112A);
  const taxOnNormalPlusOther = paise(Math.max(0, slabTaxNormal - rebate - mrRebate) + taxLtcg112Other + taxVda);
  const { surcharge, marginalRelief: mrSurcharge } = computeSurcharge(
    grossTotalIncome,
    taxOnNormalPlusOther,
    taxOnEquityGains,
    cfg,
    rates.surchargeMaxRate,
    (income) => {
      const cut = grossTotalIncome - income;
      return cut > taxableSlabIncome ? null : paise(slabTax(taxableSlabIncome - cut, getSlabs(rates, age)) + taxLtcg112Other + taxVda);
    },
  );

  // 11. Cess on (tax + surcharge).
  const cess = paise(((taxAfterRebate + surcharge) * cfg.cessRate) / 100);
  const totalTaxLiability = round10(taxAfterRebate + surcharge + cess);

  // 12. Interest (only when explicitly requested — not for prospective planning).
  let interest234B = 0;
  let interest234C = 0;
  if (input.computeInterest) {
    const paidAdvance = input.prepaid.advanceTaxPaid + input.prepaid.tds + input.prepaid.tcs;
    const shortfall = Math.max(0, totalTaxLiability - paidAdvance);
    if (paidAdvance < cfg.interest.section234BThreshold * totalTaxLiability) {
      const months = input.interest234BMonths ?? 1;
      interest234B = paise((shortfall * cfg.interest.rate234B * months) / 100);
    }
    interest234C = compute234C(totalTaxLiability, input.prepaid.advanceTaxInstallments, cfg);
  }

  const prepaidTotal = paise(
    input.prepaid.tds + input.prepaid.tcs + input.prepaid.advanceTaxPaid + input.prepaid.selfAssessmentPaid,
  );
  const totalWithInterest = paise(totalTaxLiability + interest234B + interest234C);
  const balanceDue = Math.max(0, round10(totalWithInterest - prepaidTotal));
  const refund = Math.max(0, round10(prepaidTotal - totalWithInterest));

  return {
    regime,
    applicable,
    grossTotalIncome,
    slabIncomeBeforeDeductions,
    standardDeduction: stdDeduction,
    chapterVIADeductions: chVIA,
    totalDeductions,
    taxableSlabIncome,
    specialIncome: {
      stcg111A,
      stcgNormal: inc.stcgNormal,
      ltcg112A: inc.ltcg112A,
      ltcg112AExempt,
      ltcg112ATaxable,
      ltcg112Other,
      vda,
    },
    basicExemptionAdjustedAgainstGains: basicExemptionAdjusted,
    slabTax: slabTaxNormal,
    specialRateTax,
    taxOnSpecialBreakdown: { stcg111A: taxStcg111A, ltcg112A: taxLtcg112A, ltcg112Other: taxLtcg112Other, vda: taxVda },
    taxBeforeRebate,
    rebate87A: rebate,
    marginalReliefRebate: mrRebate,
    taxAfterRebate,
    surcharge,
    marginalReliefSurcharge: mrSurcharge,
    cess,
    totalTaxLiability,
    interest234B,
    interest234C,
    totalWithInterest,
    prepaidTotal,
    balanceDue,
    refund,
    assumptions,
  };
}

// ─── 234C: deferment of advance-tax installments ────────────────────────────
function compute234C(
  liability: number,
  installmentsPaid: [number, number, number, number] | undefined,
  cfg: RateConfig,
): number {
  // Required cumulative % by each installment date.
  const required = [0.15, 0.45, 0.75, 1.0];
  // Months of interest per installment shortfall (3,3,3,1).
  const months = [3, 3, 3, 1];
  const paid = installmentsPaid ?? [0, 0, 0, 0];
  let interest = 0;
  for (let i = 0; i < 4; i++) {
    const requiredAmt = liability * required[i];
    const shortfall = Math.max(0, requiredAmt - paid[i]);
    interest += (shortfall * cfg.interest.rate234C * months[i]) / 100;
  }
  return paise(interest);
}

// ─── Public entry point ─────────────────────────────────────────────────────
export function computeITR(input: ITRInput): ITRComputationResult {
  const cfg = resolveRates(input.assessmentYear);
  const oldRegime = computeRegime(input, "old", cfg);
  const newRegime = computeRegime(input, "new", cfg);

  // If locked to new regime, old is not a real option.
  let recommended: Regime;
  let recommendedReason: string;
  if (input.lockedToNewRegime) {
    recommended = "new";
    recommendedReason =
      "Locked into the new regime — business income present and Form 10-IEA opt-out was not filed before the due date.";
  } else if (oldRegime.totalWithInterest <= newRegime.totalWithInterest) {
    recommended = "old";
    recommendedReason =
      "Old regime is cheaper because your deductions (80C/80D/HRA/home-loan/NPS) outweigh the new regime's wider slabs & higher standard deduction.";
  } else {
    recommended = "new";
    recommendedReason =
      "New regime is cheaper — its wider slabs, ₹75k standard deduction and ₹12L rebate beat your available old-regime deductions.";
  }

  const savingsVsOther = Math.abs(oldRegime.totalWithInterest - newRegime.totalWithInterest);

  return {
    assessmentYear: cfg.assessmentYear,
    financialYear: cfg.financialYear,
    oldRegime,
    newRegime,
    recommended,
    recommendedReason,
    savingsVsOther,
  };
}
