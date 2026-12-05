/**
 * ITR module public surface.
 *
 * Replaces the former flat `src/lib/itr.ts`. Import from "@/lib/itr".
 */

export * from "./types";
export * from "./rates";
export { computeITR } from "./engine";
export { computeAdvanceTax } from "./advance-tax";
export type { AdvanceTaxSchedule, AdvanceTaxInstallment } from "./advance-tax";
// reconcile.ts touches the database; import it directly so this barrel stays client-safe.
export type { ReconciledIncome, HeadSource } from "./reconcile";
export { computePresumptive } from "./presumptive";
export type { PresumptiveInput, PresumptiveResult, PresumptiveScheme } from "./presumptive";
export { selectITRForm } from "./form-select";
export type { FormSelection, FormSelectionProfile } from "./form-select";
export { DEDUCTION_CHECKLIST, checklistForRegime } from "./deductions";
export type { DeductionItem } from "./deductions";
export { buildScheduleMap, buildITRJson, buildWorksheetHtml } from "./schedules";
export type { ScheduleLine, ITRJsonExport } from "./schedules";

// ── Input builders ──────────────────────────────────────────────────────────
import type { ITRInput, IncomeHeads, Deductions, PrepaidTaxes } from "./types";

/** Zeroed income heads — spread and override the fields you have. */
export function emptyIncome(): IncomeHeads {
  return {
    salary: 0,
    salaryExemptions: 0,
    housePropertyIncome: 0,
    homeLoanInterestSelfOccupied: 0,
    businessIncome: 0,
    otherIncome: 0,
    stcg111A: 0,
    stcgNormal: 0,
    ltcg112A: 0,
    ltcg112Other: 0,
    vda: 0,
  };
}

export function emptyDeductions(): Deductions {
  return {
    s80C: 0,
    s80CCD1B: 0,
    s80CCD2: 0,
    s80D: 0,
    s80DSeniorParents: 0,
    s80E: 0,
    s80G: 0,
    s80TTA: 0,
    s80TTB: 0,
    s80EEB: 0,
    s80DDB: 0,
    s80U: 0,
    otherChapterVIA: 0,
  };
}

export function emptyPrepaid(): PrepaidTaxes {
  return { tds: 0, tcs: 0, advanceTaxPaid: 0, selfAssessmentPaid: 0 };
}

/**
 * Build a full ITRInput from a partial, flat payload (e.g. an API body or a
 * legacy form). Unknown keys are ignored; missing numbers default to 0. This is
 * the single normalisation point so no route hand-rolls input assembly.
 */
export function buildITRInput(partial: {
  assessmentYear: string;
  residentialStatus?: ITRInput["residentialStatus"];
  ageBracket?: ITRInput["ageBracket"];
  income?: Partial<IncomeHeads> & Record<string, number>;
  deductions?: Partial<Deductions> & Record<string, number>;
  prepaid?: Partial<PrepaidTaxes>;
  lockedToNewRegime?: boolean;
  computeInterest?: boolean;
  interest234BMonths?: number;
}): ITRInput {
  const rawIncome = (partial.income ?? {}) as Record<string, number>;
  const rawDed = (partial.deductions ?? {}) as Record<string, number>;

  // `homeLoanInterestSelfOccupied` and `salaryExemptions` are ENGINE income-head
  // modifiers (they alter taxable salary / house-property income), but UIs often
  // group them visually with deductions. Accept them from either bucket and
  // canonicalise into income so they are never silently dropped.
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
  const homeLoan = num(rawIncome.homeLoanInterestSelfOccupied ?? rawDed.homeLoanInterestSelfOccupied);
  const salaryExemptions = num(rawIncome.salaryExemptions ?? rawDed.salaryExemptions);

  const income: IncomeHeads = {
    ...emptyIncome(),
    ...partial.income,
    homeLoanInterestSelfOccupied: homeLoan,
    salaryExemptions,
  };

  return {
    assessmentYear: partial.assessmentYear,
    residentialStatus: partial.residentialStatus ?? "RESIDENT",
    ageBracket: partial.ageBracket ?? "BELOW_60",
    income,
    deductions: { ...emptyDeductions(), ...partial.deductions },
    prepaid: { ...emptyPrepaid(), ...partial.prepaid },
    lockedToNewRegime: partial.lockedToNewRegime ?? false,
    computeInterest: partial.computeInterest ?? false,
    interest234BMonths: partial.interest234BMonths,
  };
}
