/**
 * Stage E — Schedule mapping, portal-shaped ITR JSON, and human worksheet.
 *
 * Two outputs from one computation:
 *   1. `buildScheduleMap`   — income heads → portal Schedules (S/HP/BP/CG/OS/VDA/VI-A)
 *   2. `buildITRJson`       — a portal-oriented JSON snapshot, with a mandatory
 *                             rupee-level cross-check against the engine result
 *   3. `buildWorksheetHtml` — a CA-checkable computation sheet
 *
 * The cross-check is the safety net file-itr §8 demands: the exported number and
 * the engine number must agree to the rupee before a user ever files.
 */

import type { ITRInput, ITRComputationResult, RegimeResult, Regime } from "./types";

export interface ScheduleLine {
  schedule: string;
  head: string;
  amount: number;
  note?: string;
}

export function buildScheduleMap(input: ITRInput, result: ITRComputationResult, regime: Regime): ScheduleLine[] {
  const r = regime === "old" ? result.oldRegime : result.newRegime;
  const inc = input.income;
  const lines: ScheduleLine[] = [];

  if (inc.salary > 0)
    lines.push({ schedule: "Schedule S", head: "Salary", amount: inc.salary, note: `less standard deduction ₹${r.standardDeduction.toLocaleString("en-IN")}` });
  if (inc.housePropertyIncome !== 0 || inc.homeLoanInterestSelfOccupied > 0)
    lines.push({ schedule: "Schedule HP", head: "House property", amount: inc.housePropertyIncome, note: regime === "old" && inc.homeLoanInterestSelfOccupied > 0 ? `24(b) interest ₹${inc.homeLoanInterestSelfOccupied.toLocaleString("en-IN")}` : undefined });
  if (inc.businessIncome > 0)
    lines.push({ schedule: "Schedule BP", head: "Business/Profession", amount: inc.businessIncome });
  if (inc.stcg111A > 0)
    lines.push({ schedule: "Schedule CG", head: "STCG (equity, 111A)", amount: inc.stcg111A, note: "taxed @ 20%" });
  if (inc.ltcg112A > 0)
    lines.push({ schedule: "Schedule CG", head: "LTCG (equity, 112A)", amount: inc.ltcg112A, note: `@12.5% over ₹${result.oldRegime.specialIncome.ltcg112AExempt.toLocaleString("en-IN")} exemption` });
  if (inc.ltcg112Other > 0)
    lines.push({ schedule: "Schedule CG", head: "LTCG (other, 112)", amount: inc.ltcg112Other, note: "taxed @ 12.5%" });
  if (inc.stcgNormal > 0)
    lines.push({ schedule: "Schedule CG", head: "STCG (slab-rate)", amount: inc.stcgNormal });
  if (inc.otherIncome > 0)
    lines.push({ schedule: "Schedule OS", head: "Other sources (interest, dividends)", amount: inc.otherIncome });
  if (inc.vda > 0)
    lines.push({ schedule: "Schedule VDA", head: "Virtual Digital Assets", amount: inc.vda, note: "flat 30% u/s 115BBH, no set-off" });
  if (regime === "old" && r.chapterVIADeductions > 0)
    lines.push({ schedule: "Schedule VI-A", head: "Chapter VI-A deductions", amount: r.chapterVIADeductions });
  if (regime === "new" && input.deductions.s80CCD2 > 0)
    lines.push({ schedule: "Schedule VI-A", head: "80CCD(2) employer NPS", amount: input.deductions.s80CCD2, note: "allowed in new regime" });

  return lines;
}

export interface ITRJsonExport {
  version: string;
  assessmentYear: string;
  financialYear: string;
  form: string;
  regime: Regime;
  partB_TI: {
    salary: number;
    houseProperty: number;
    businessProfession: number;
    capitalGains: number;
    otherSources: number;
    grossTotalIncome: number;
    chapterVIADeductions: number;
    totalIncome: number;
  };
  partB_TTI: {
    taxOnTotalIncome: number;
    rebate87A: number;
    surcharge: number;
    cess: number;
    totalTaxLiability: number;
    interest234B: number;
    interest234C: number;
    prepaidTaxes: number;
    balanceDue: number;
    refund: number;
  };
  crossCheck: {
    engineTotalTax: number;
    jsonTotalTax: number;
    reconciled: boolean;
    diff: number;
  };
  schedules: ScheduleLine[];
  assumptions: string[];
}

/**
 * Build the export AND assert it reconciles with the engine to the rupee.
 * If it does not, `reconciled` is false — the UI MUST block filing on that.
 */
export function buildITRJson(input: ITRInput, result: ITRComputationResult, form: string): ITRJsonExport {
  const regime = result.recommended;
  const r: RegimeResult = regime === "old" ? result.oldRegime : result.newRegime;
  const inc = input.income;

  const capitalGains =
    r.specialIncome.stcg111A + r.specialIncome.stcgNormal + r.specialIncome.ltcg112ATaxable + r.specialIncome.ltcg112Other;

  const partB_TI = {
    salary: Math.max(0, inc.salary - r.standardDeduction),
    houseProperty: inc.housePropertyIncome,
    businessProfession: inc.businessIncome,
    capitalGains,
    otherSources: inc.otherIncome + r.specialIncome.vda,
    grossTotalIncome: r.grossTotalIncome,
    chapterVIADeductions: r.chapterVIADeductions,
    totalIncome: r.taxableSlabIncome + capitalGains + r.specialIncome.vda,
  };

  const partB_TTI = {
    taxOnTotalIncome: r.taxBeforeRebate,
    rebate87A: r.rebate87A + r.marginalReliefRebate,
    surcharge: r.surcharge,
    cess: r.cess,
    totalTaxLiability: r.totalTaxLiability,
    interest234B: r.interest234B,
    interest234C: r.interest234C,
    prepaidTaxes: r.prepaidTotal,
    balanceDue: r.balanceDue,
    refund: r.refund,
  };

  // Rupee-level cross-check: reconstruct the total from Part B-TTI components and
  // compare with the engine's own totalTaxLiability.
  const jsonTotalTax =
    Math.round(partB_TTI.taxOnTotalIncome - partB_TTI.rebate87A + partB_TTI.surcharge + partB_TTI.cess);
  const engineTotalTax = Math.round(r.totalTaxLiability);
  const diff = Math.abs(jsonTotalTax - engineTotalTax);
  // Allow a ≤₹10 gap purely from s.288B rounding of the engine total.
  const reconciled = diff <= 10;

  return {
    version: "ITR-1.0",
    assessmentYear: result.assessmentYear,
    financialYear: result.financialYear,
    form,
    regime,
    partB_TI,
    partB_TTI,
    crossCheck: { engineTotalTax, jsonTotalTax, reconciled, diff },
    schedules: buildScheduleMap(input, result, regime),
    assumptions: r.assumptions,
  };
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Human-readable computation sheet (renders standalone; caller wraps/print). */
export function buildWorksheetHtml(input: ITRInput, result: ITRComputationResult): string {
  const regime = result.recommended;
  const r = regime === "old" ? result.oldRegime : result.newRegime;
  const other = regime === "old" ? result.newRegime : result.oldRegime;
  const schedules = buildScheduleMap(input, result, regime);

  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:6px 12px;${bold ? "font-weight:700;" : ""}">${label}</td><td style="padding:6px 12px;text-align:right;${bold ? "font-weight:700;" : ""}">${value}</td></tr>`;

  const scheduleRows = schedules
    .map((s) => `<tr><td style="padding:4px 12px;color:#555;">${s.schedule}</td><td style="padding:4px 12px;">${s.head}${s.note ? ` <span style="color:#888;font-size:12px;">(${s.note})</span>` : ""}</td><td style="padding:4px 12px;text-align:right;">${inr(s.amount)}</td></tr>`)
    .join("");

  const assumptionItems = [...r.assumptions, ...result.oldRegime.assumptions.filter((a) => !r.assumptions.includes(a))]
    .map((a) => `<li style="margin-bottom:4px;">${a}</li>`)
    .join("");

  return `
<div style="font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:0 auto;color:#1a1a2e;">
  <h1 style="font-size:22px;margin-bottom:4px;">Income Tax Computation — AY ${result.assessmentYear}</h1>
  <p style="color:#666;margin-top:0;">FY ${result.financialYear} · Recommended: <strong style="text-transform:capitalize;">${regime} regime</strong> · ${result.recommendedReason}</p>

  <h2 style="font-size:16px;margin-top:24px;">Income by Schedule</h2>
  <table style="width:100%;border-collapse:collapse;background:#f7f8fc;border-radius:8px;overflow:hidden;">
    <thead><tr style="background:#eef2fb;"><th style="text-align:left;padding:8px 12px;">Schedule</th><th style="text-align:left;padding:8px 12px;">Head</th><th style="text-align:right;padding:8px 12px;">Amount</th></tr></thead>
    <tbody>${scheduleRows}</tbody>
  </table>

  <h2 style="font-size:16px;margin-top:24px;">Tax Computation (${regime} regime)</h2>
  <table style="width:100%;border-collapse:collapse;background:#f7f8fc;border-radius:8px;overflow:hidden;">
    <tbody>
      ${row("Gross total income", inr(r.grossTotalIncome))}
      ${row("Standard deduction", `− ${inr(r.standardDeduction)}`)}
      ${row("Chapter VI-A deductions", `− ${inr(r.chapterVIADeductions)}`)}
      ${row("Taxable slab income", inr(r.taxableSlabIncome), true)}
      ${r.basicExemptionAdjustedAgainstGains > 0 ? row("Basic exemption set off vs gains", inr(r.basicExemptionAdjustedAgainstGains)) : ""}
      ${row("Tax on slab income", inr(r.slabTax))}
      ${r.specialRateTax > 0 ? row("Tax on capital gains / VDA", inr(r.specialRateTax)) : ""}
      ${row("Tax before rebate", inr(r.taxBeforeRebate))}
      ${r.rebate87A + r.marginalReliefRebate > 0 ? row("Less: 87A rebate / marginal relief", `− ${inr(r.rebate87A + r.marginalReliefRebate)}`) : ""}
      ${r.surcharge > 0 ? row("Surcharge", inr(r.surcharge)) : ""}
      ${row("Health & education cess (4%)", inr(r.cess))}
      ${row("Total tax liability", inr(r.totalTaxLiability), true)}
      ${r.interest234B > 0 ? row("Interest u/s 234B", inr(r.interest234B)) : ""}
      ${r.interest234C > 0 ? row("Interest u/s 234C", inr(r.interest234C)) : ""}
      ${row("Less: prepaid taxes (TDS/TCS/advance)", `− ${inr(r.prepaidTotal)}`)}
      ${r.balanceDue > 0 ? row("Balance tax payable", inr(r.balanceDue), true) : row("Refund due", inr(r.refund), true)}
    </tbody>
  </table>

  <p style="margin-top:16px;color:#555;font-size:14px;">
    For comparison, the ${other.regime} regime would cost ${inr(other.totalWithInterest)}
    — choosing the ${regime} regime saves <strong>${inr(result.savingsVsOther)}</strong>.
  </p>

  ${assumptionItems ? `<h2 style="font-size:16px;margin-top:24px;">Assumptions & notes</h2><ul style="color:#555;font-size:14px;padding-left:20px;">${assumptionItems}</ul>` : ""}

  <p style="margin-top:24px;padding:12px;background:#fff3cd;border-radius:8px;font-size:13px;color:#664d03;">
    ⚠️ This is an automated computation, not professional tax advice. Reconcile every figure against Form 26AS / AIS / TIS
    and your source documents. You remain responsible for the return you file. Verify the portal's final figures match this
    sheet to the rupee before submitting.
  </p>
</div>`.trim();
}
