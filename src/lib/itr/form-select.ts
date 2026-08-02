/**
 * Stage D — ITR form selection (file-itr §5 decision tree, codified).
 *
 * Returns the recommended form WITH the reasons and any blockers, so the UI can
 * explain *why* rather than assert. Deliberately conservative: when a filer sits
 * on a boundary (e.g. income near ₹50L with capital gains) we escalate to the
 * safer, more capable form (ITR-2/3) rather than the simpler one.
 */

import type { ITRForm } from "./types";

export interface FormSelectionProfile {
  totalIncome: number;
  isResident: boolean;
  hasSalary: boolean;
  housePropertyCount: number; // number of house properties
  hasCapitalGains: boolean;
  hasVDA: boolean; // crypto
  hasBusinessIncome: boolean;
  usesPresumptive: boolean; // 44AD/44ADA
  hasForeignAssetsOrIncome: boolean;
  isDirectorOrUnlistedShares: boolean;
  hasBroughtForwardLosses: boolean;
}

export interface FormSelection {
  form: ITRForm;
  reasons: string[];
  blockers: string[]; // conditions that pushed us off a simpler form
}

const FIFTY_LAKH = 5000000;

export function selectITRForm(p: FormSelectionProfile): FormSelection {
  const reasons: string[] = [];
  const blockers: string[] = [];

  // ITR-3 conditions (most capable — business not qualifying for ITR-4, or
  // business alongside capital gains, or director/unlisted shares).
  const needsITR3 =
    (p.hasBusinessIncome && !p.usesPresumptive) ||
    (p.hasBusinessIncome && p.hasCapitalGains) ||
    (p.hasBusinessIncome && p.hasVDA) ||
    p.isDirectorOrUnlistedShares;

  if (needsITR3) {
    if (p.hasBusinessIncome && !p.usesPresumptive) reasons.push("Business/professional income under regular books (not presumptive).");
    if (p.hasBusinessIncome && (p.hasCapitalGains || p.hasVDA)) reasons.push("Business income together with capital gains / VDA.");
    if (p.isDirectorOrUnlistedShares) reasons.push("Director in a company or holder of unlisted shares.");
    return { form: "ITR-3", reasons, blockers };
  }

  // ITR-4 (Sugam): presumptive business/profession, income ≤ ₹50L, no capital gains/VDA.
  const itr4Eligible =
    p.usesPresumptive &&
    p.isResident &&
    p.totalIncome <= FIFTY_LAKH &&
    !p.hasCapitalGains &&
    !p.hasVDA &&
    p.housePropertyCount <= 1 &&
    !p.hasForeignAssetsOrIncome &&
    !p.isDirectorOrUnlistedShares;

  if (p.usesPresumptive) {
    if (itr4Eligible) {
      reasons.push("Presumptive business/profession (44AD/44ADA), resident, total income ≤ ₹50L, no capital gains.");
      return { form: "ITR-4", reasons, blockers };
    }
    // Presumptive but disqualified from ITR-4 → ITR-3.
    if (p.totalIncome > FIFTY_LAKH) blockers.push("Total income exceeds ₹50L — ITR-4 not allowed.");
    if (p.hasCapitalGains) blockers.push("Capital gains present — ITR-4 not allowed.");
    if (p.hasVDA) blockers.push("VDA/crypto present — ITR-4 not allowed.");
    if (!p.isResident) blockers.push("Non-resident — ITR-4 not allowed.");
    if (p.housePropertyCount > 1) blockers.push("More than one house property — ITR-4 not allowed.");
    if (p.hasForeignAssetsOrIncome) blockers.push("Foreign assets/income — ITR-4 not allowed.");
    reasons.push("Presumptive income but disqualified from ITR-4 (see blockers) → ITR-3.");
    return { form: "ITR-3", reasons, blockers };
  }

  // ITR-1 (Sahaj): resident, income ≤ ₹50L, salary + one HP + other sources, no CG/business.
  const itr1Eligible =
    p.isResident &&
    p.totalIncome <= FIFTY_LAKH &&
    !p.hasCapitalGains &&
    !p.hasVDA &&
    !p.hasBusinessIncome &&
    p.housePropertyCount <= 1 &&
    !p.hasForeignAssetsOrIncome &&
    !p.isDirectorOrUnlistedShares &&
    !p.hasBroughtForwardLosses;

  if (itr1Eligible) {
    reasons.push("Resident, total income ≤ ₹50L, salary + up to one house property + other sources, no capital gains or business.");
    return { form: "ITR-1", reasons, blockers };
  }

  // Otherwise ITR-2: salary + capital gains + multiple properties, no business.
  if (p.hasCapitalGains || p.hasVDA) blockers.push("Capital gains / VDA present — beyond ITR-1.");
  if (p.totalIncome > FIFTY_LAKH) blockers.push("Total income exceeds ₹50L — beyond ITR-1.");
  if (p.housePropertyCount > 1) blockers.push("More than one house property — beyond ITR-1.");
  if (!p.isResident) blockers.push("Non-resident — beyond ITR-1.");
  if (p.hasForeignAssetsOrIncome) blockers.push("Foreign assets/income — beyond ITR-1.");
  if (p.hasBroughtForwardLosses) blockers.push("Brought-forward losses to set off — beyond ITR-1.");
  reasons.push("Salary/capital-gains/multiple-property profile without business income.");
  return { form: "ITR-2", reasons, blockers };
}
