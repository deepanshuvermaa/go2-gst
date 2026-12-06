import { buildITRInput, computeITR } from "./itr";

// Free public calculators. Rules are for FY 2025-26 (AY 2026-27) unless noted;
// each tool page states its assumptions in plain words.

const round2 = (n: number) => Math.round(n * 100) / 100;

export function gst({ amount, rate, includesGst, interstate }: { amount: number; rate: number; includesGst: boolean; interstate: boolean }) {
  const base = includesGst ? amount * 100 / (100 + rate) : amount;
  const tax = includesGst ? amount - base : amount * rate / 100;
  return {
    base: round2(base), tax: round2(tax), total: round2(base + tax),
    igst: interstate ? round2(tax) : 0, cgst: interstate ? 0 : round2(tax / 2), sgst: interstate ? 0 : round2(tax / 2),
  };
}

// Section 10(13A): the least of HRA received, rent minus 10% of salary, and 50%
// (metro) or 40% of salary is tax free. Salary here is basic plus DA. Old regime only.
export function hra({ basic, hraReceived, rentPaid, metro }: { basic: number; hraReceived: number; rentPaid: number; metro: boolean }) {
  const limits = { received: hraReceived, rentOverTenPercent: Math.max(0, rentPaid - basic * 0.1), shareOfSalary: basic * (metro ? 0.5 : 0.4) };
  const exempt = Math.max(0, Math.min(limits.received, limits.rentOverTenPercent, limits.shareOfSalary));
  return { exempt: round2(exempt), taxable: round2(Math.max(0, hraReceived - exempt)), limits };
}

export const GRATUITY_TAX_FREE_LIMIT = 2_000_000;

// Payment of Gratuity Act: 15 days' pay per year of service, a month taken as
// 26 working days, and a final part-year of 6 months or more counts as a year.
// Employers outside the Act use 30 days and completed years only.
export function gratuity({ monthlyBasic, years, months, coveredByAct }: { monthlyBasic: number; years: number; months: number; coveredByAct: boolean }) {
  const serviceYears = years + (coveredByAct && months >= 6 ? 1 : 0);
  const amount = monthlyBasic * 15 * serviceYears / (coveredByAct ? 26 : 30);
  return {
    eligible: years >= 5,
    serviceYears,
    amount: round2(amount),
    taxFree: round2(Math.min(amount, GRATUITY_TAX_FREE_LIMIT)),
    taxable: round2(Math.max(0, amount - GRATUITY_TAX_FREE_LIMIT)),
  };
}

// GSTR-1 and GSTR-3B late fee (CGST plus SGST together): ₹50 a day, ₹20 for a
// nil return, capped by annual turnover. Interest is 18% a year on tax paid late in cash.
export function gstLateFee({ daysLate, nilReturn, turnover, taxPaidLate }: { daysLate: number; nilReturn: boolean; turnover: number; taxPaidLate: number }) {
  const days = Math.max(0, Math.floor(daysLate));
  const cap = nilReturn ? 500 : turnover <= 15_000_000 ? 2_000 : turnover <= 50_000_000 ? 5_000 : 10_000;
  const lateFee = Math.min(days * (nilReturn ? 20 : 50), cap);
  const interest = round2(taxPaidLate * 0.18 * days / 365);
  return { days, lateFee, cap, interest, total: round2(lateFee + interest) };
}

export type AgeBracket = "BELOW_60" | "SENIOR" | "SUPER_SENIOR";

export function incomeTax({ salary, otherIncome = 0, age = "BELOW_60", deductions = {} }: {
  salary: number; otherIncome?: number; age?: AgeBracket;
  deductions?: { s80C?: number; s80D?: number; hraExempt?: number; homeLoanInterest?: number; professionalTax?: number };
}) {
  const result = computeITR(buildITRInput({
    assessmentYear: "2026-27", ageBracket: age, residentialStatus: "RESIDENT", computeInterest: false,
    income: {
      salary, otherIncome, homeLoanInterestSelfOccupied: deductions.homeLoanInterest ?? 0,
      // shortcut: professional tax goes through salaryExemptions, which the engine applies in the old regime only (as the law does). Revisit if the engine gains a 16(iii) field.
      salaryExemptions: (deductions.hraExempt ?? 0) + (deductions.professionalTax ?? 0),
    },
    deductions: { s80C: deductions.s80C ?? 0, s80D: deductions.s80D ?? 0 },
  }));
  const oldTax = result.oldRegime.totalTaxLiability;
  const newTax = result.newRegime.totalTaxLiability;
  return { oldTax, newTax, better: newTax <= oldTax ? "new" as const : "old" as const, saving: Math.abs(oldTax - newTax), oldTaxable: result.oldRegime.taxableSlabIncome, newTaxable: result.newRegime.taxableSlabIncome };
}

// CTC to take-home pay. Basic is a share of CTC; PF is 12% of basic from both the
// employer (inside CTC) and the employee, on basic capped at ₹15,000 a month
// unless the employer contributes on the full basic.
export function takeHome({ ctc, basicPercent = 50, pfOnFullBasic = false, gratuityInCtc = false, professionalTax = 2_400 }: {
  ctc: number; basicPercent?: number; pfOnFullBasic?: boolean; gratuityInCtc?: boolean; professionalTax?: number;
}) {
  const basic = ctc * basicPercent / 100;
  const pf = Math.round(0.12 * (pfOnFullBasic ? basic : Math.min(basic, 180_000)));
  const gratuityShare = gratuityInCtc ? Math.round(basic * 0.0481) : 0;
  const gross = Math.max(0, ctc - pf - gratuityShare);
  const tax = incomeTax({ salary: gross, deductions: { s80C: pf, professionalTax } });
  const incomeTaxPaid = Math.min(tax.oldTax, tax.newTax);
  const yearly = Math.max(0, gross - pf - professionalTax - incomeTaxPaid);
  return { basic: Math.round(basic), gross, employeePf: pf, employerPf: pf, gratuityShare, professionalTax, incomeTax: incomeTaxPaid, regime: tax.better, yearly, monthly: Math.round(yearly / 12) };
}
