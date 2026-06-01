/**
 * Tax Intelligence Engine
 * Analyzes transactions and generates CA-level insights with exact savings amounts.
 * Each insight has: type, severity, title, explanation (simple language), action, and savings amount.
 */

export interface TaxInsight {
  type: "itc_exception" | "hsn_rate" | "vendor_alert" | "rcm" | "itc_expiry" | "scheme" | "credit_note" | "restructure";
  severity: "high" | "medium" | "low";
  title: string;
  explanation: string;
  action: string;
  savingsAmount: number;
  field?: string; // which field triggered this
}

// ─── HSN Rate Database (common items) ────────────────────────────────────────

const HSN_RATES: Record<string, { rate: number; description: string }> = {
  "8471": { rate: 18, description: "Computers & laptops" },
  "8302": { rate: 18, description: "Base metal mountings/fittings" },
  "8415": { rate: 28, description: "Air conditioners" },
  "8418": { rate: 18, description: "Refrigerators" },
  "8443": { rate: 18, description: "Printers" },
  "8504": { rate: 18, description: "Electrical transformers" },
  "8517": { rate: 18, description: "Telephones/smartphones" },
  "8528": { rate: 18, description: "Monitors/TVs" },
  "4820": { rate: 12, description: "Paper/stationery" },
  "4802": { rate: 12, description: "Paper products" },
  "4901": { rate: 0, description: "Printed books" },
  "6116": { rate: 12, description: "Knitted gloves" },
  "6203": { rate: 12, description: "Men's clothing" },
  "6204": { rate: 12, description: "Women's clothing" },
  "9954": { rate: 18, description: "Construction services" },
  "9963": { rate: 5, description: "Accommodation services" },
  "9964": { rate: 5, description: "Passenger transport" },
  "9965": { rate: 5, description: "Goods transport (GTA)" },
  "9966": { rate: 18, description: "Rental of transport" },
  "9971": { rate: 18, description: "Financial services" },
  "9972": { rate: 18, description: "Real estate services" },
  "9973": { rate: 18, description: "Leasing services" },
  "9982": { rate: 18, description: "Legal/accounting services" },
  "9983": { rate: 18, description: "Consulting services" },
  "9984": { rate: 18, description: "Telecom services" },
  "9985": { rate: 18, description: "IT services" },
  "9986": { rate: 18, description: "Support services" },
  "9987": { rate: 18, description: "Maintenance/repair" },
  "9988": { rate: 18, description: "Manufacturing services" },
  "9992": { rate: 18, description: "Education services" },
  "9993": { rate: 18, description: "Health services" },
  "9995": { rate: 18, description: "Recreation services" },
  "9961": { rate: 5, description: "Restaurant services (non-AC)" },
  "9963a": { rate: 18, description: "Hotel (>₹7500/night)" },
  "0401": { rate: 0, description: "Milk" },
  "0713": { rate: 0, description: "Pulses/dal" },
  "1006": { rate: 0, description: "Rice" },
  "1001": { rate: 0, description: "Wheat" },
  "2201": { rate: 18, description: "Mineral water" },
  "2202": { rate: 28, description: "Aerated drinks" },
  "3004": { rate: 12, description: "Medicines" },
  "3401": { rate: 18, description: "Soap/detergent" },
  "7308": { rate: 18, description: "Iron/steel structures" },
  "8703": { rate: 28, description: "Motor cars" },
  "8711": { rate: 28, description: "Motorcycles" },
};

// ─── ITC Exception Rules ─────────────────────────────────────────────────────

interface ExceptionRule {
  blockedCategory: string;
  keywords: string[];
  exception: string;
  question: string;
}

const ITC_EXCEPTIONS: ExceptionRule[] = [
  {
    blockedCategory: "food",
    keywords: ["food", "restaurant", "catering", "meal", "lunch", "dinner", "breakfast", "swiggy", "zomato"],
    exception: "ITC is allowed if this is outdoor catering provided as part of a service to your client, or if you're in the food business",
    question: "Was this for a client event or are you in the food/hospitality business?",
  },
  {
    blockedCategory: "vehicle",
    keywords: ["car", "vehicle", "motor", "automobile", "bike", "scooter", "fuel", "petrol", "diesel"],
    exception: "ITC is allowed if the vehicle is used for: transporting goods, passenger transport (>13 seats), driving school, or if you're a car dealer",
    question: "Is this vehicle used for goods transport, passenger service, or resale?",
  },
  {
    blockedCategory: "rent-a-cab",
    keywords: ["cab", "taxi", "uber", "ola", "ride", "transport"],
    exception: "ITC is allowed if providing transport to employees is mandatory (factory workers, women employees after 8 PM under Factories Act)",
    question: "Is employee transport mandatory for your business under any law?",
  },
  {
    blockedCategory: "health_insurance",
    keywords: ["health insurance", "medical insurance", "group insurance", "mediclaim"],
    exception: "ITC is allowed if health insurance is mandatory under law (like ESIC) or provided to ALL employees as part of CTC",
    question: "Is this insurance provided to all employees as part of their compensation?",
  },
  {
    blockedCategory: "construction",
    keywords: ["construction", "building", "renovation", "interior", "civil work"],
    exception: "ITC is allowed if you're a builder/developer constructing for further sale, or if it's plant & machinery (not building)",
    question: "Is this construction for resale or is it plant/machinery (not a building)?",
  },
  {
    blockedCategory: "membership",
    keywords: ["gym", "club", "membership", "fitness", "sports"],
    exception: "ITC is allowed if provided to all employees as a welfare measure and included in CTC",
    question: "Is this provided to all employees as part of their benefits package?",
  },
];

// ─── Main Analysis Function ──────────────────────────────────────────────────

export function analyzeTransaction(tx: {
  sellerGstin: string | null;
  sellerName: string | null;
  buyerGstin: string | null;
  category: string | null;
  itcEligible: boolean | null;
  itcBlockedReason: string | null;
  grandTotal: number;
  totalTax: number;
  subtotal: number;
  supplyType: string | null;
  invoiceDate: string | null;
  documentType: string;
  lineItems: { hsnCode: string | null; description: string | null; gstRatePercent: number | null; taxableValue: number | null; cgstAmount: number | null; sgstAmount: number | null; igstAmount: number | null }[];
}): TaxInsight[] {
  const insights: TaxInsight[] = [];

  // 1. ITC Exception Finder
  if (!tx.itcEligible && tx.totalTax > 0) {
    const category = (tx.category || "").toLowerCase();
    const sellerName = (tx.sellerName || "").toLowerCase();
    const itemDescs = tx.lineItems.map(li => (li.description || "").toLowerCase()).join(" ");
    const allText = `${category} ${sellerName} ${itemDescs}`;

    for (const rule of ITC_EXCEPTIONS) {
      if (rule.keywords.some(kw => allText.includes(kw))) {
        insights.push({
          type: "itc_exception",
          severity: "high",
          title: `₹${Math.round(tx.totalTax)} ITC might be claimable`,
          explanation: rule.exception,
          action: rule.question,
          savingsAmount: tx.totalTax,
        });
        break;
      }
    }
  }

  // 2. No GSTIN = No ITC + RCM Alert
  if (!tx.sellerGstin && tx.grandTotal > 0) {
    insights.push({
      type: "vendor_alert",
      severity: "high",
      title: `₹${Math.round(tx.totalTax || tx.grandTotal * 0.18)} ITC lost — no seller GSTIN`,
      explanation: "Without a GST invoice from a registered seller, you cannot claim Input Tax Credit. You're paying the full GST out of pocket.",
      action: "Next time, buy from a GST-registered vendor to save this amount. Ask this vendor for their GSTIN.",
      savingsAmount: tx.totalTax || tx.grandTotal * 0.18,
    });

    // RCM on purchases from unregistered dealers (if applicable)
    if (tx.grandTotal > 5000) {
      insights.push({
        type: "rcm",
        severity: "medium",
        title: "Reverse Charge may apply",
        explanation: "When you buy from an unregistered dealer, you may need to pay GST yourself under Reverse Charge (Section 9(4)). The good news: you can claim this as ITC immediately.",
        action: "Report this in your GSTR-3B under 'Inward supplies liable to reverse charge'. Net cost: ₹0 but non-reporting = ₹10,000 penalty.",
        savingsAmount: 10000,
      });
    }
  }

  // 3. HSN Rate Validator
  for (const item of tx.lineItems) {
    if (!item.hsnCode || !item.gstRatePercent || !item.taxableValue) continue;
    const hsn4 = item.hsnCode.substring(0, 4);
    const correctRate = HSN_RATES[hsn4];
    if (correctRate && Math.abs(correctRate.rate - item.gstRatePercent) > 0.5) {
      const overcharge = item.taxableValue * (item.gstRatePercent - correctRate.rate) / 100;
      if (overcharge > 0) {
        insights.push({
          type: "hsn_rate",
          severity: "medium",
          title: `₹${Math.round(overcharge)} overcharged on "${item.description || hsn4}"`,
          explanation: `HSN ${item.hsnCode} (${correctRate.description}) should be taxed at ${correctRate.rate}% but you were charged ${item.gstRatePercent}%.`,
          action: "Ask the vendor to issue a credit note for the difference, or raise a dispute.",
          savingsAmount: overcharge,
        });
      }
    }
  }

  // 4. ITC Expiry Alert
  if (tx.invoiceDate && tx.itcEligible && tx.totalTax > 0) {
    const invoiceDate = new Date(tx.invoiceDate);
    const fy = invoiceDate.getMonth() >= 3 ? invoiceDate.getFullYear() : invoiceDate.getFullYear() - 1;
    const deadline = new Date(fy + 1, 10, 30); // 30 Nov of next FY
    const now = new Date();
    const daysLeft = Math.floor((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

    if (daysLeft > 0 && daysLeft <= 90) {
      insights.push({
        type: "itc_expiry",
        severity: daysLeft <= 30 ? "high" : "medium",
        title: `₹${Math.round(tx.totalTax)} ITC expires in ${daysLeft} days`,
        explanation: `ITC from FY ${fy}-${(fy + 1).toString().slice(2)} must be claimed by 30 Nov ${fy + 1}. After that, this money is gone forever.`,
        action: "Include this in your next GSTR-3B filing before the deadline.",
        savingsAmount: tx.totalTax,
      });
    }
  }

  // 5. Expense Restructuring Tips
  if (tx.itcEligible === false && tx.totalTax > 100) {
    const category = (tx.category || "").toLowerCase();

    if (category.includes("travel") || category.includes("transport")) {
      insights.push({
        type: "restructure",
        severity: "low",
        title: "Tip: Lease instead of own",
        explanation: "If you're using personal vehicles for business, consider leasing. Lease rental GST (18%) is fully claimable as ITC, unlike vehicle purchase.",
        action: "For regular business travel, a leased vehicle saves 18% GST on every rental payment.",
        savingsAmount: tx.totalTax,
      });
    }

    if (category.includes("office") || category.includes("supplies")) {
      if (!tx.sellerGstin) {
        insights.push({
          type: "restructure",
          severity: "low",
          title: "Tip: Buy from registered vendors",
          explanation: "Same products on Amazon Business or Flipkart Wholesale come with GST invoices. You'd save the full tax amount as ITC.",
          action: "Switch to a registered vendor for this category to claim ITC on every purchase.",
          savingsAmount: tx.totalTax || tx.grandTotal * 0.15,
        });
      }
    }
  }

  return insights;
}

// ─── Aggregate Insights for Dashboard ────────────────────────────────────────

export interface SavingsSummary {
  totalSaved: number;
  totalAtRisk: number;
  totalLost: number;
  insightCounts: Record<string, number>;
  topInsights: TaxInsight[];
}

export function computeSavingsSummary(allInsights: { txId: string; insights: TaxInsight[] }[]): SavingsSummary {
  let totalSaved = 0;
  let totalAtRisk = 0;
  let totalLost = 0;
  const insightCounts: Record<string, number> = {};
  const allFlat: TaxInsight[] = [];

  for (const { insights } of allInsights) {
    for (const insight of insights) {
      allFlat.push(insight);
      insightCounts[insight.type] = (insightCounts[insight.type] || 0) + 1;

      if (insight.severity === "high") {
        totalAtRisk += insight.savingsAmount;
      } else if (insight.type === "vendor_alert" && insight.title.includes("lost")) {
        totalLost += insight.savingsAmount;
      } else {
        totalSaved += insight.savingsAmount;
      }
    }
  }

  // Top 5 highest-value insights
  const topInsights = allFlat
    .sort((a, b) => b.savingsAmount - a.savingsAmount)
    .slice(0, 5);

  return { totalSaved, totalAtRisk, totalLost, insightCounts, topInsights };
}

// ─── Scheme Optimizer ────────────────────────────────────────────────────────

export interface SchemeRecommendation {
  currentScheme: "regular" | "composition";
  recommendedScheme: "regular" | "composition" | "no_change";
  annualTurnover: number;
  currentTaxBurden: number;
  projectedTaxBurden: number;
  annualSavings: number;
  tradeoffs: string[];
  eligible: boolean;
  reason: string;
}

export function analyzeScheme(params: {
  annualTurnover: number;
  annualITCClaimed: number;
  annualTaxPaid: number;
  hasInterstateSales: boolean;
  isServiceProvider: boolean;
}): SchemeRecommendation {
  const { annualTurnover, annualITCClaimed, annualTaxPaid, hasInterstateSales, isServiceProvider } = params;

  const limit = isServiceProvider ? 5000000 : 15000000; // ₹50L services, ₹1.5Cr goods
  const compositionRate = isServiceProvider ? 0.06 : 0.01; // 6% services, 1% goods

  if (annualTurnover > limit) {
    return {
      currentScheme: "regular", recommendedScheme: "no_change", annualTurnover,
      currentTaxBurden: annualTaxPaid, projectedTaxBurden: annualTaxPaid, annualSavings: 0,
      tradeoffs: [], eligible: false, reason: `Turnover ₹${(annualTurnover / 100000).toFixed(1)}L exceeds composition limit of ₹${(limit / 100000).toFixed(0)}L`,
    };
  }

  if (hasInterstateSales) {
    return {
      currentScheme: "regular", recommendedScheme: "no_change", annualTurnover,
      currentTaxBurden: annualTaxPaid, projectedTaxBurden: annualTaxPaid, annualSavings: 0,
      tradeoffs: [], eligible: false, reason: "Inter-state sales not allowed under composition scheme",
    };
  }

  const compositionTax = annualTurnover * compositionRate;
  const regularNetTax = annualTaxPaid - annualITCClaimed;
  const savings = regularNetTax - compositionTax;

  if (savings > 0) {
    return {
      currentScheme: "regular", recommendedScheme: "composition", annualTurnover,
      currentTaxBurden: regularNetTax, projectedTaxBurden: compositionTax, annualSavings: savings,
      eligible: true, reason: `Switching to composition saves ₹${Math.round(savings).toLocaleString("en-IN")}/year`,
      tradeoffs: [
        "Cannot claim ITC on purchases",
        "Cannot issue tax invoices (customers can't claim ITC from you)",
        "Cannot sell on e-commerce platforms",
        "Must file only 1 annual return instead of 12 monthly",
      ],
    };
  }

  return {
    currentScheme: "regular", recommendedScheme: "no_change", annualTurnover,
    currentTaxBurden: regularNetTax, projectedTaxBurden: compositionTax, annualSavings: 0,
    eligible: true, reason: "Regular scheme is better for you — your ITC claims exceed composition savings",
    tradeoffs: [],
  };
}
