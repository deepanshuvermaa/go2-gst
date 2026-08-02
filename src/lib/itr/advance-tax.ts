/**
 * Advance-tax scheduling. Config-driven installments; presumptive filers pay
 * 100% by 15 March. `nextDue` is computed against a caller-supplied "as of" date
 * so callers in a workflow context can pass a fixed date (no hidden Date.now()).
 */

import { resolveRates } from "./rates";

export interface AdvanceTaxInstallment {
  label: string;
  dueDate: string; // "MM-DD"
  dueDateLabel: string; // "15 Jun 2025"
  cumulativePercent: number;
  cumulativeAmount: number;
  installmentAmount: number;
  paidCumulative: number;
  shortfall: number;
}

export interface AdvanceTaxSchedule {
  required: boolean;
  totalLiability: number;
  presumptive: boolean;
  installments: AdvanceTaxInstallment[];
  alreadyPaid: number;
  nextDue: { label: string; dueDateLabel: string; amount: number } | null;
  note: string;
}

/**
 * @param annualTaxLiability  net tax payable for the year (after TDS/TCS)
 * @param assessmentYear      e.g. "2026-27"
 * @param opts.alreadyPaid    total advance tax paid so far
 * @param opts.installmentsPaid cumulative paid at each of the 4 dates
 * @param opts.presumptive    44AD/44ADA filer → single 15-Mar installment
 * @param opts.asOf           reference date for "next due" (defaults to now)
 */
export function computeAdvanceTax(
  annualTaxLiability: number,
  assessmentYear: string,
  opts: {
    alreadyPaid?: number;
    installmentsPaid?: [number, number, number, number];
    presumptive?: boolean;
    asOf?: Date;
  } = {},
): AdvanceTaxSchedule {
  const cfg = resolveRates(assessmentYear);
  const { threshold } = cfg.advanceTax;
  const alreadyPaid = opts.alreadyPaid ?? 0;
  const presumptive = opts.presumptive ?? false;

  if (annualTaxLiability < threshold) {
    return {
      required: false,
      totalLiability: annualTaxLiability,
      presumptive,
      installments: [],
      alreadyPaid,
      nextDue: null,
      note: `Advance tax not required — liability below ₹${threshold.toLocaleString("en-IN")}.`,
    };
  }

  // FY starts in the calendar year = AY-startYear - 1. AY "2026-27" → FY starts 2025.
  const ayStart = parseInt(assessmentYear.split("-")[0], 10);
  const fyStartYear = ayStart - 1;

  const schedule = presumptive
    ? ([["Full", "03-15", 100]] as [string, string, number][])
    : cfg.advanceTax.installments;

  const asOf = opts.asOf ?? new Date();

  const installments: AdvanceTaxInstallment[] = schedule.map(([label, dueDate, cumPct], i) => {
    const [mm, dd] = dueDate.split("-").map(Number);
    // Q4/15-Mar falls in the *next* calendar year (the AY start year).
    const year = mm >= 4 ? fyStartYear : fyStartYear + 1;
    const cumulativeAmount = Math.round((annualTaxLiability * cumPct) / 100);
    const prevCum = i === 0 ? 0 : Math.round((annualTaxLiability * schedule[i - 1][2]) / 100);
    const paidCumulative = opts.installmentsPaid?.[i] ?? alreadyPaid;
    return {
      label,
      dueDate,
      dueDateLabel: `${dd} ${monthName(mm)} ${year}`,
      cumulativePercent: cumPct,
      cumulativeAmount,
      installmentAmount: cumulativeAmount - prevCum,
      paidCumulative,
      shortfall: Math.max(0, cumulativeAmount - paidCumulative),
      _year: year,
      _mm: mm,
      _dd: dd,
    } as AdvanceTaxInstallment & { _year: number; _mm: number; _dd: number };
  });

  // Next due = first installment whose date is on/after `asOf` with a shortfall.
  let nextDue: AdvanceTaxSchedule["nextDue"] = null;
  for (const inst of installments as (AdvanceTaxInstallment & { _year: number; _mm: number; _dd: number })[]) {
    const due = new Date(inst._year, inst._mm - 1, inst._dd, 23, 59, 59);
    if (due >= asOf && inst.shortfall > 0) {
      nextDue = { label: inst.label, dueDateLabel: inst.dueDateLabel, amount: inst.shortfall };
      break;
    }
  }

  // Strip internal fields.
  const clean = installments.map(({ ...rest }) => {
    delete (rest as Record<string, unknown>)._year;
    delete (rest as Record<string, unknown>)._mm;
    delete (rest as Record<string, unknown>)._dd;
    return rest;
  });

  return {
    required: true,
    totalLiability: annualTaxLiability,
    presumptive,
    installments: clean,
    alreadyPaid,
    nextDue,
    note: presumptive
      ? "Presumptive (44AD/44ADA) filer: entire advance tax payable in one installment by 15 March."
      : "Pay each installment by its due date to avoid interest u/s 234C.",
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthName(mm: number): string {
  return MONTHS[mm - 1] ?? "";
}
