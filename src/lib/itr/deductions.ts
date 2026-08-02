/**
 * Chapter VI-A deduction checklist (old regime) + employer NPS (both regimes).
 * Drives the proactive prompting in the ITR UI and the AI chat: we ask whether
 * the filer has each of these before finalising, so nothing legitimate is missed.
 *
 * Adapted from the file-itr deduction checklist, made data-driven.
 */

export interface DeductionItem {
  /** Maps to a key on the engine's Deductions interface (or "" for HP/salary items). */
  field:
    | "s80C"
    | "s80CCD1B"
    | "s80CCD2"
    | "s80D"
    | "s80DSeniorParents"
    | "s80E"
    | "s80G"
    | "s80TTA"
    | "s80TTB"
    | "s80EEB"
    | "s80DDB"
    | "s80U"
    | "homeLoanInterestSelfOccupied"
    | "salaryExemptions";
  section: string;
  label: string;
  cap: number | null; // null = no statutory cap
  bothRegimes: boolean; // available in the new regime too?
  prompt: string; // question to ask the user
  examples: string;
}

export const DEDUCTION_CHECKLIST: DeductionItem[] = [
  {
    field: "s80C",
    section: "80C",
    label: "Investments & payments",
    cap: 150000,
    bothRegimes: false,
    prompt: "Do you have any 80C investments — EPF, PPF, ELSS, LIC/term premiums, children's tuition, home-loan principal, NSC, or Sukanya Samriddhi?",
    examples: "EPF, PPF, ELSS, LIC, tuition fees, home-loan principal, NSC, SSY",
  },
  {
    field: "s80CCD1B",
    section: "80CCD(1B)",
    label: "Self NPS (extra)",
    cap: 50000,
    bothRegimes: false,
    prompt: "Did you contribute to NPS out of your own pocket? An extra ₹50,000 over the 80C limit is deductible.",
    examples: "Own NPS Tier-1 contribution",
  },
  {
    field: "s80CCD2",
    section: "80CCD(2)",
    label: "Employer NPS",
    cap: null,
    bothRegimes: true,
    prompt: "Does your employer contribute to your NPS? This is deductible in BOTH regimes (up to 14% of salary for the new regime).",
    examples: "Employer NPS contribution on your behalf",
  },
  {
    field: "s80D",
    section: "80D",
    label: "Health insurance (self/family)",
    cap: 25000,
    bothRegimes: false,
    prompt: "Do you pay health-insurance premiums for yourself/family? Up to ₹25,000 (₹50,000 if senior).",
    examples: "Mediclaim, preventive check-up",
  },
  {
    field: "s80DSeniorParents",
    section: "80D",
    label: "Health insurance (parents)",
    cap: 50000,
    bothRegimes: false,
    prompt: "Do you pay health-insurance premiums for your parents? Up to ₹50,000 if they are senior citizens.",
    examples: "Parents' mediclaim",
  },
  {
    field: "homeLoanInterestSelfOccupied",
    section: "24(b)",
    label: "Home-loan interest (self-occupied)",
    cap: 200000,
    bothRegimes: false,
    prompt: "Do you have a home loan on a self-occupied property? Interest up to ₹2,00,000 is deductible (old regime).",
    examples: "Lender's interest certificate",
  },
  {
    field: "salaryExemptions",
    section: "HRA/10(13A)",
    label: "HRA & other salary exemptions",
    cap: null,
    bothRegimes: false,
    prompt: "Do you pay rent and receive HRA? The exempt portion (old regime) needs rent paid & landlord PAN if rent > ₹1L/yr.",
    examples: "HRA, LTA",
  },
  {
    field: "s80E",
    section: "80E",
    label: "Education-loan interest",
    cap: null,
    bothRegimes: false,
    prompt: "Are you repaying an education loan? The full interest is deductible (no cap) for up to 8 years.",
    examples: "Education-loan interest certificate",
  },
  {
    field: "s80G",
    section: "80G",
    label: "Donations",
    cap: null,
    bothRegimes: false,
    prompt: "Did you donate to any charity/relief fund? 50%–100% deductible with the donee's PAN.",
    examples: "PM CARES, registered NGOs",
  },
  {
    field: "s80TTA",
    section: "80TTA",
    label: "Savings interest (below 60)",
    cap: 10000,
    bothRegimes: false,
    prompt: "Did you earn savings-account interest? Up to ₹10,000 is deductible (if you're below 60).",
    examples: "SB account interest",
  },
  {
    field: "s80TTB",
    section: "80TTB",
    label: "Interest (senior citizen)",
    cap: 50000,
    bothRegimes: false,
    prompt: "If you're a senior citizen, up to ₹50,000 of savings + FD interest is deductible.",
    examples: "SB + FD interest (senior)",
  },
  {
    field: "s80EEB",
    section: "80EEB",
    label: "Electric-vehicle loan interest",
    cap: 150000,
    bothRegimes: false,
    prompt: "Do you have a loan for an electric vehicle? Interest up to ₹1,50,000 is deductible.",
    examples: "EV loan interest",
  },
  {
    field: "s80DDB",
    section: "80DDB",
    label: "Specified illness treatment",
    cap: 100000,
    bothRegimes: false,
    prompt: "Did you incur medical expenses for specified diseases (self/dependent)? Up to ₹40k (₹1L if senior).",
    examples: "Cancer, kidney failure, etc. — prescription needed",
  },
  {
    field: "s80U",
    section: "80U",
    label: "Self disability",
    cap: 125000,
    bothRegimes: false,
    prompt: "Do you have a certified disability? Flat ₹75,000 (₹1,25,000 if severe) is deductible.",
    examples: "Disability certificate",
  },
];

/** Items relevant given the chosen regime. */
export function checklistForRegime(regime: "old" | "new"): DeductionItem[] {
  return regime === "new" ? DEDUCTION_CHECKLIST.filter((d) => d.bothRegimes) : DEDUCTION_CHECKLIST;
}
