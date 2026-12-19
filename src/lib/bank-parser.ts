// Category patterns for auto-classification
const CATEGORY_PATTERNS: { pattern: RegExp; category: string; confidence: number }[] = [
  // UPI patterns
  { pattern: /UPI\/.+\/SWIGGY|ZOMATO|DOMINOS/i, category: "food_entertainment", confidence: 0.95 },
  { pattern: /UPI\/.+\/UBER|OLA|RAPIDO/i, category: "travel", confidence: 0.95 },
  { pattern: /UPI\/.+\/AMAZON|FLIPKART|MYNTRA/i, category: "shopping", confidence: 0.9 },
  { pattern: /UPI\/.+\/PHONEPE|PAYTM|GPAY/i, category: "transfer", confidence: 0.7 },
  // NEFT/RTGS
  { pattern: /NEFT.*SALARY|SAL\s/i, category: "salary", confidence: 0.95 },
  { pattern: /NEFT.*RENT|HOUSE\s*RENT/i, category: "rent", confidence: 0.9 },
  { pattern: /NEFT.*GST|TAX\s*PAYMENT/i, category: "gst_payment", confidence: 0.95 },
  { pattern: /NEFT.*TDS/i, category: "tds_payment", confidence: 0.95 },
  // EMI/Loans
  { pattern: /EMI|LOAN\s*REPAY/i, category: "loan_emi", confidence: 0.95 },
  // Insurance
  { pattern: /LIC|INSURANCE|HDFC\s*LIFE|ICICI\s*PRU/i, category: "insurance", confidence: 0.9 },
  // Utilities
  { pattern: /ELECTRICITY|BESCOM|TATA\s*POWER|ADANI\s*ELEC/i, category: "utilities", confidence: 0.95 },
  { pattern: /AIRTEL|JIO|VODAFONE|BSNL|BROADBAND/i, category: "utilities", confidence: 0.9 },
  { pattern: /WATER\s*BILL|BWSSB/i, category: "utilities", confidence: 0.95 },
  // Bank charges
  { pattern: /CHARGES|ANNUAL\s*FEE|MAINTENANCE|SMS\s*ALERT/i, category: "bank_charges", confidence: 0.9 },
  // Interest
  { pattern: /INT\s*PAID|INTEREST\s*CREDIT/i, category: "interest", confidence: 0.9 },
  // ATM
  { pattern: /ATM\s*WDL|CASH\s*WDL|ATM/i, category: "cash_withdrawal", confidence: 0.95 },
  // Subscriptions
  { pattern: /NETFLIX|SPOTIFY|YOUTUBE|ADOBE|MICROSOFT|AWS|GOOGLE\s*CLOUD/i, category: "software", confidence: 0.9 },
];

export function categorizeTransaction(description: string): { category: string; confidence: number } {
  for (const { pattern, category, confidence } of CATEGORY_PATTERNS) {
    if (pattern.test(description)) return { category, confidence };
  }
  return { category: "other", confidence: 0.3 };
}

export function detectBank(header: string): string {
  const h = header.toLowerCase();
  if (h.includes("hdfc")) return "HDFC Bank";
  if (h.includes("icici")) return "ICICI Bank";
  if (h.includes("sbi") || h.includes("state bank")) return "State Bank of India";
  if (h.includes("axis")) return "Axis Bank";
  if (h.includes("kotak")) return "Kotak Mahindra Bank";
  if (h.includes("yes bank")) return "Yes Bank";
  if (h.includes("idfc")) return "IDFC First Bank";
  if (h.includes("bob") || h.includes("baroda")) return "Bank of Baroda";
  if (h.includes("pnb") || h.includes("punjab national")) return "Punjab National Bank";
  if (h.includes("canara")) return "Canara Bank";
  return "Unknown Bank";
}
