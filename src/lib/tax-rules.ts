import { buildITRInput, computeITR, computePresumptive } from "./itr";
import { gst } from "./calculators";

export type CreditDecision = {
  itcEligible: boolean;
  eligiblePercent: number;
  reasonCode: string;
  legalCitation: string;
  reason: string;
};

const BLOCKS: { code: string; citation: string; reason: string; test: (text: string) => boolean }[] = [
  { code: "MOTOR_VEHICLE", citation: "CGST Act, Section 17(5)(a)", reason: "GST on cars and bikes is usually blocked unless you sell, rent, or train people on vehicles.", test: (t) => /\b(car|bike|motor vehicle|scooter)\b/.test(t) && !/\b(taxi|transport of goods|driving school)\b/.test(t) },
  { code: "FOOD_BEVERAGE", citation: "CGST Act, Section 17(5)(b)", reason: "GST on food, drinks, and client meals is blocked unless you yourself supply food.", test: (t) => /\b(food|beverage|restaurant|lunch|dinner|catering|meal)\b/.test(t) },
  { code: "CLUB_FITNESS", citation: "CGST Act, Section 17(5)(b)", reason: "Club and gym memberships do not give GST credit.", test: (t) => /\b(club|gym|fitness|membership)\b/.test(t) },
  { code: "PERSONAL_TRAVEL", citation: "CGST Act, Section 17(5)(g)", reason: "Personal or employee holiday travel is blocked credit.", test: (t) => /\b(holiday|vacation|leave travel|personal travel)\b/.test(t) },
  { code: "HEALTH_BEAUTY", citation: "CGST Act, Section 17(5)(b)", reason: "Health, cosmetic, and beauty services are blocked unless that is your own business.", test: (t) => /\b(health|cosmetic|beauty|spa)\b/.test(t) },
];

export function classifyBlockedCredit(input: { category?: string | null; hsn?: string | null; description?: string | null; documentType?: string | null; sellerGstinValid?: boolean | null }): CreditDecision {
  const text = `${input.category ?? ""} ${input.hsn ?? ""} ${input.description ?? ""}`.toLowerCase();
  if (input.documentType && !["tax_invoice", "credit_note", "debit_note"].includes(input.documentType)) {
    return { itcEligible: false, eligiblePercent: 0, reasonCode: "NO_TAX_INVOICE", legalCitation: "CGST Act, Section 16(2)", reason: "Only a tax invoice can give GST credit. A label, receipt, or bill of supply is not enough." };
  }
  if (input.sellerGstinValid === false) {
    return { itcEligible: false, eligiblePercent: 0, reasonCode: "SELLER_GSTIN", legalCitation: "CGST Act, Section 16(2)", reason: "Without a valid supplier GST number you cannot claim the GST back." };
  }
  const blocked = BLOCKS.find((rule) => rule.test(text));
  if (blocked) return { itcEligible: false, eligiblePercent: 0, reasonCode: blocked.code, legalCitation: blocked.citation, reason: blocked.reason };
  return { itcEligible: true, eligiblePercent: 100, reasonCode: "ELIGIBLE", legalCitation: "CGST Act, Section 16(1)", reason: "This looks like a normal business purchase. Claim the GST only after the bill appears in GSTR-2B." };
}

export type PayMode = "business" | "personal" | "cash";

export function looksLikeCapital(text: string) {
  return /\b(laptop|computer|printer|machinery|equipment|furniture|camera|monitor|server)\b/i.test(text);
}

export function purchaseImpact(input: {
  itemCategory: string; basePrice: number; gstRate: number; businessIncome: number; taxRegime: "old" | "new"; capital?: boolean;
  includesGst?: boolean; documentType?: string | null; sellerGstinValid?: boolean | null; paymentMode?: PayMode; paidAmount?: number | null;
}) {
  const priced = gst({ amount: input.basePrice, rate: input.gstRate, includesGst: !!input.includesGst, interstate: false });
  const basePrice = priced.base;
  const planning = input.documentType == null;
  const credit = classifyBlockedCredit({
    category: input.itemCategory,
    description: input.itemCategory,
    documentType: planning ? "tax_invoice" : input.documentType,
    sellerGstinValid: planning ? true : input.sellerGstinValid,
  });
  const gstSaved = credit.itcEligible ? priced.tax * credit.eligiblePercent / 100 : 0;
  const cashBlocked = input.paymentMode === "cash" && (input.paidAmount ?? basePrice + priced.tax) > 10_000 && !input.capital;
  const deductible = cashBlocked ? 0 : input.capital ? basePrice * 0.4 : basePrice + (credit.itcEligible ? 0 : priced.tax);
  const before = computeITR(buildITRInput({ assessmentYear: "2026-27", income: { businessIncome: input.businessIncome } }));
  const after = computeITR(buildITRInput({ assessmentYear: "2026-27", income: { businessIncome: Math.max(0, input.businessIncome - deductible) } }));
  const regime = input.taxRegime === "old" ? "oldRegime" : "newRegime";
  const incomeTaxSaved = Math.max(0, before[regime].totalTaxLiability - after[regime].totalTaxLiability);
  const bestMethod = credit.itcEligible
    ? "Pay from the business account or business UPI, and get a tax invoice with the seller GSTIN and your GSTIN."
    : "Payment mode will not unlock GST credit on this item. Keep a bill for your records and pay in a way you can prove.";
  const paymentNote = input.paymentMode === "cash" && (input.paidAmount ?? basePrice + priced.tax) > 10_000
    ? "Cash above ₹10,000 can stop the income-tax deduction. Pay by business UPI, card, or bank."
    : input.paymentMode === "personal"
      ? "A personal UPI or card can still work if the tax invoice is in the business name. Business payment is cleaner for your CA."
      : input.paymentMode === "cash"
        ? "Cash is fine for a small bill. Keep the tax invoice if you want GST credit."
        : "Business payment keeps the bank trail and the bill together.";
  return {
    credit,
    gstSaved: Math.round(gstSaved),
    incomeTaxSaved: Math.round(incomeTaxSaved),
    effectivePrice: Math.round(basePrice + priced.tax - gstSaved - incomeTaxSaved),
    citation: cashBlocked ? "Income Tax Act, Section 40A(3)" : input.capital ? "Income Tax Act, Section 32" : "Income Tax Act, Section 37(1)",
    vendorHint: credit.itcEligible ? "Ask the seller to print your GSTIN on a tax invoice." : "A GSTIN on this bill will not unlock credit. Keep the bill for your records.",
    bestMethod,
    paymentNote,
    cashCitation: "Income Tax Act, Section 40A(3)",
  };
}

function indiaDay(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

export function imsWindow(now = new Date()) {
  const today = indiaDay(now);
  const deadline = today.day > 14
    ? { year: today.month === 12 ? today.year + 1 : today.year, month: today.month === 12 ? 1 : today.month + 1, day: 14 }
    : { year: today.year, month: today.month, day: 14 };
  const start = Date.UTC(today.year, today.month - 1, today.day);
  const end = Date.UTC(deadline.year, deadline.month - 1, deadline.day);
  const daysLeft = Math.round((end - start) / 86_400_000);
  return { deadline, daysLeft, urgent: daysLeft <= 5 };
}

const PERSONAL_SPEND = /\b(swiggy|zomato|netflix|spotify|myntra|amazon pay|atm|cash wdl|personal)\b/i;
const BUSINESS_SPEND = /\b(gst|tds|aws|google cloud|adobe|microsoft|airtel|jio|electricity|office rent|invoice)\b/i;
const BUSINESS_CATEGORIES = new Set(["software", "utilities", "gst_payment", "tds_payment", "bank_charges", "rent"]);

export function classifySpend(description: string, category?: string | null) {
  const text = `${description} ${category ?? ""}`;
  if (PERSONAL_SPEND.test(text) && !BUSINESS_SPEND.test(text)) {
    return { kind: "PERSONAL" as const, reason: "Looks personal. Keep it out of business books unless you have a work bill." };
  }
  if (BUSINESS_SPEND.test(text) || BUSINESS_CATEGORIES.has(category ?? "")) {
    return { kind: "BUSINESS" as const, reason: "Looks like a business cost. Match it to a bill before you claim it." };
  }
  return { kind: "CHECK" as const, reason: "Check this line. Mark it business only if it was for work." };
}

export function supplierRisk(input: { missingCredit: number; mismatches: number; blockedShare: number }) {
  if (input.missingCredit >= 2 || input.blockedShare >= 0.6) return { grade: "RED" as const, reason: "This supplier is costing you credit or sending blocked bills." };
  if (input.missingCredit || input.mismatches || input.blockedShare > 0) return { grade: "YELLOW" as const, reason: "Check this supplier before you claim the GST." };
  return { grade: "GREEN" as const, reason: "Bills from this supplier currently look claimable." };
}

export function presumptiveCheck(scheme: "44AD" | "44ADA", receipts: number, cashReceipts = 0) {
  return computePresumptive({ assessmentYear: "2026-27", scheme, grossReceipts: receipts, cashReceipts });
}

export function classifyNotice(text: string) {
  const value = text.toLowerCase();
  if (/demand|recovery|drc-0?7|outstanding/.test(value)) return { severity: "DEMAND_NOTICE" as const, citation: "CGST Act, Section 73 / 74", summary: "The department is asking you to pay. Do not ignore the date on the notice." };
  if (/audit|inspection|adt-/.test(value)) return { severity: "AUDIT_NOTICE" as const, citation: "CGST Act, Section 65", summary: "They want to check your books. Collect bills, returns, and bank statements." };
  if (/late fee|interest|gstr-3b.*not filed|non.?filing/.test(value)) return { severity: "LATE_FEE" as const, citation: "CGST Act, Section 47", summary: "This is about a late return or late fee. File or pay quickly to stop extra interest." };
  return { severity: "ROUTINE_MISMATCH" as const, citation: "CGST Act, Section 61", summary: "This looks like a mismatch question. Compare the notice with your bills and GSTR-2B before you reply." };
}

export function booksShield(input: { eligibleItc: number; matchedItc: number | null; lateFeePaid: number; healthScore: number }) {
  const unclaimed = input.matchedItc == null ? null : Math.max(0, input.eligibleItc - input.matchedItc);
  return {
    healthScore: input.healthScore,
    unclaimedItc: unclaimed,
    lateFeePaid: input.lateFeePaid,
    noticeRisk: (unclaimed ?? 0) > 0 || input.lateFeePaid > 0 || input.healthScore < 70,
  };
}
