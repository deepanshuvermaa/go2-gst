/**
 * Statutory rates for Assessment Year 2026-27 (Financial Year 2025-26).
 * Basis: Finance Act 2025 (post Budget 2025) + Finance (No.2) Act 2024 capital-gains changes.
 *
 * ⚠️ SINGLE SOURCE OF TRUTH. Do not hardcode any of these numbers in engine.ts.
 * ⚠️ RE-VERIFY every value against the Finance Act before each filing season.
 *
 * Confidence: moderate-high. The capital-gains regime changed on 23-Jul-2024
 * (STCG 111A 15%→20%, LTCG 112A 10%→12.5% with ₹1.25L exemption, LTCG-other
 * 20%-with-indexation→12.5%-without). New-regime slabs & ₹12L rebate are per
 * Budget 2025. Anything uncertain is flagged in `notes`.
 */

import type { RateConfig } from "./index";

export const AY_2026_27: RateConfig = {
  assessmentYear: "2026-27",
  financialYear: "2025-26",

  new: {
    // Standard deduction applies against SALARY only (₹75k in new regime).
    standardDeduction: 75000,
    // Slabs: [from, to, ratePercent]
    slabs: [
      [0, 400000, 0],
      [400000, 800000, 5],
      [800000, 1200000, 10],
      [1200000, 1600000, 15],
      [1600000, 2000000, 20],
      [2000000, 2400000, 25],
      [2400000, Infinity, 30],
    ],
    // Basic exemption threshold used for the resident basic-exemption-vs-gains adjustment.
    basicExemption: 400000,
    // 87A: full rebate when taxable (normal) income ≤ ceiling; capped at maxRebate.
    // New regime post-Budget-2025: ₹12L ceiling, up to ₹60,000, WITH marginal relief.
    rebate87A: { incomeCeiling: 1200000, maxRebate: 60000, marginalRelief: true },
    // New regime caps surcharge at 25% (the 37% band does not apply).
    surchargeMaxRate: 25,
    // Chapter VI-A is disallowed in new regime EXCEPT employer NPS 80CCD(2).
    allowChapterVIA: false,
    allow80CCD2: true,
    allowSalaryExemptions: false, // HRA/LTA not available
    allowSelfOccupiedInterest: false, // 24(b) self-occupied loss not allowed
  },

  old: {
    standardDeduction: 50000,
    // Age-bracket slabs.
    slabsByAge: {
      BELOW_60: [
        [0, 250000, 0],
        [250000, 500000, 5],
        [500000, 1000000, 20],
        [1000000, Infinity, 30],
      ],
      SENIOR: [
        [0, 300000, 0],
        [300000, 500000, 5],
        [500000, 1000000, 20],
        [1000000, Infinity, 30],
      ],
      SUPER_SENIOR: [
        [0, 500000, 0],
        [500000, 1000000, 20],
        [1000000, Infinity, 30],
      ],
    },
    basicExemptionByAge: { BELOW_60: 250000, SENIOR: 300000, SUPER_SENIOR: 500000 },
    // Old regime 87A: taxable income ≤ ₹5L → up to ₹12,500. No marginal relief band.
    rebate87A: { incomeCeiling: 500000, maxRebate: 12500, marginalRelief: false },
    surchargeMaxRate: 37,
    allowChapterVIA: true,
    allow80CCD2: true,
    allowSalaryExemptions: true,
    allowSelfOccupiedInterest: true,
  },

  // Surcharge bands on income tax, by TOTAL income. [from, to, ratePercent].
  surcharge: [
    [5000000, 10000000, 10],
    [10000000, 20000000, 15],
    [20000000, 50000000, 25],
    [50000000, Infinity, 37],
  ],
  // Surcharge on 111A/112A equity gains & dividends is capped at this rate.
  capitalGainsSurchargeCap: 15,

  cessRate: 4, // Health & Education Cess on (tax + surcharge)

  specialRates: {
    stcg111A: 20, // listed equity STCG, STT paid (post 23-Jul-2024)
    ltcg112A: { rate: 12.5, annualExemption: 125000 }, // listed equity LTCG
    ltcg112Other: 12.5, // property/unlisted LTCG without indexation (post 23-Jul-2024)
    vda115BBH: 30, // crypto/NFT — flat, no set-off, no deductions
  },

  // Chapter VI-A statutory caps. Enforced by the engine on claimed amounts.
  deductionCaps: {
    s80C: 150000,
    s80CCD1B: 50000,
    s80CCD2: Infinity, // capped as % of salary in practice; caller responsible
    s80D: 25000,
    s80DSeniorParents: 50000,
    s80E: Infinity,
    s80G: Infinity,
    s80TTA: 10000,
    s80TTB: 50000,
    s80EEB: 150000,
    s80DDB: 100000,
    s80U: 125000,
    homeLoanInterestSelfOccupied: 200000, // 24(b)
    houseLossSetOffCap: 200000, // max HP loss set off against other heads
  },

  advanceTax: {
    threshold: 10000, // no advance tax if liability < ₹10,000
    // [label, dueDate(MM-DD), cumulativePercent]
    installments: [
      ["Q1", "06-15", 15],
      ["Q2", "09-15", 45],
      ["Q3", "12-15", 75],
      ["Q4", "03-15", 100],
    ],
    // Presumptive (44AD/44ADA) filers pay 100% by 15 March in a single installment.
    presumptiveSingleInstallmentPercent: 100,
  },

  interest: {
    rate234B: 1, // % per month (simple), on shortfall of assessed tax vs 90% advance
    rate234C: 1, // % per month, deferment of installments
    section234BThreshold: 0.9, // advance tax must cover ≥ 90% to avoid 234B
  },

  presumptive: {
    // 44AD: business. Deemed profit 8% cash / 6% digital. Turnover cap.
    s44AD: { rateCash: 8, rateDigital: 6, turnoverCap: 30000000, turnoverCapNonCash: 30000000, turnoverCapDefault: 20000000 },
    // 44ADA: profession. Deemed profit 50%. Receipts cap.
    s44ADA: { rate: 50, receiptsCap: 7500000, receiptsCapDefault: 5000000 },
    // The higher caps (3Cr / 75L) require cash receipts ≤ 5% of turnover.
    cashReceiptsThresholdPercent: 5,
  },

  notes: [
    "Capital-gains rates reflect the 23-Jul-2024 change. Assets sold BEFORE that date follow old rates (STCG 15%, LTCG 10%/20%-indexed) — not modelled here; flag such cases to a CA.",
    "87A rebate is applied ONLY against slab tax on normal income, never against 111A/112A/112/115BBH special-rate tax. This matches the income-tax e-filing utility's behaviour and never over-claims a refund.",
    "Standard deduction is applied against salary income only; a filer with no salary receives none.",
  ],
};
