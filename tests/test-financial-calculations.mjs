import assert from "node:assert/strict";
import { test } from "node:test";
import { computeGSTR3B } from "../src/lib/gstr3b.ts";
import { generateGSTR1 } from "../src/lib/gstr1.ts";
import { buildITRInput, computeAdvanceTax, computeITR, computePresumptive } from "../src/lib/itr/index.ts";
import { financialYear, invoiceAmounts } from "../src/lib/billing-invoices.ts";
import { parseCSV, parseTallyXML } from "../src/lib/bulk-import.ts";

test("GSTR-1 applies the inter-state B2C threshold for the filing month", () => {
  const sale = {
    id: "sale", invoiceNumber: "01", documentType: "TAX_INVOICE", invoiceDate: new Date("2024-08-15"),
    sellerGstin: "27AAACR5055K1Z7", sellerStateCode: "27", buyerStateCode: "29", buyerGstin: null,
    reverseCharge: false, supplyType: "INTER_STATE", grandTotal: 150_000, subtotal: 150_000,
    totalIgst: 0, totalCgst: 0, totalSgst: 0, totalCess: 0, lineItems: [],
  };
  const count = (period, changes = {}) => generateGSTR1(sale.sellerGstin, period, [{ ...sale, ...changes }]).b2cl.length;
  assert.equal(count("072024"), 0);
  assert.equal(count("072024", { grandTotal: 250_001 }), 1);
  assert.equal(count("082024"), 1);
  assert.equal(count("082024", { grandTotal: 100_000 }), 0);
  assert.equal(count("082024", { supplyType: "INTRA_STATE", buyerStateCode: "27" }), 0);
});

test("GSTR-1 marks ordinary B2C sales as OE and splits HSN by rate", async () => {
  const { validateGstr1 } = await import("../src/lib/gstr1.ts");
  const sale = {
    id: "sale", invoiceNumber: "INV-1", documentType: "TAX_INVOICE", invoiceDate: new Date("2026-03-15"),
    sellerGstin: "27AAACR5055K1Z7", sellerStateCode: "27", buyerStateCode: "27", buyerGstin: null,
    reverseCharge: false, supplyType: "INTRA_STATE", grandTotal: 1180, subtotal: 1000,
    totalIgst: 0, totalCgst: 90, totalSgst: 90, totalCess: 0,
    lineItems: [{ hsnCode: "8471", taxableValue: 1000, gstRatePercent: 18, cgstAmount: 90, sgstAmount: 90, igstAmount: 0, cessAmount: 0, quantity: 1, unit: "NOS" }],
  };
  const draft = generateGSTR1(sale.sellerGstin, "032026", [sale]);
  assert.equal(draft.b2cs[0].typ, "OE");
  assert.equal(draft.hsn.hsn_b2c[0].rt, 18);
  assert.equal(draft.doc_issue.doc_det[0].docs[0].from, "INV-1");
  assert.equal(validateGstr1([sale]).length, 0);
  const inter = { ...sale, supplyType: "INTER_STATE", totalIgst: 180, totalCgst: 0, totalSgst: 0,
    lineItems: [{ ...sale.lineItems[0], igstAmount: 180, cgstAmount: 0, sgstAmount: 0 }] };
  for (const pos of ["29", "19"]) {
    assert.deepEqual(validateGstr1([{ ...inter, buyerStateCode: pos, placeOfSupplyCode: pos }]), []);
  }
  assert.ok(validateGstr1([{ ...inter, placeOfSupplyCode: "27" }]).some((issue) => issue.field === "placeOfSupply"));
  assert.ok(validateGstr1([{ ...sale, subtotal: 800 }]).some((issue) => issue.field === "lineItems"));
  assert.ok(validateGstr1([{ ...sale, lineItems: [{ ...sale.lineItems[0], hsnCode: null }] }]).length > 0);
  const gapped = generateGSTR1(sale.sellerGstin, "032026", [
    sale,
    { ...sale, id: "sale-2", invoiceNumber: "INV-3" },
  ]);
  assert.equal(gapped.doc_issue.doc_det[0].docs.length, 2);
  assert.equal(gapped.doc_issue.doc_det[0].docs[0].totnum, 1);
  assert.equal(gapped.doc_issue.doc_det[0].docs[1].from, "INV-3");
  assert.ok(validateGstr1([{ ...sale, supplyType: "INTER_STATE", buyerStateCode: null, sellerStateCode: "27" }]).some((issue) => issue.field === "placeOfSupply"));
});

test("CSV sales preserve party identity, explicit destination and gross vs taxable values", () => {
  const parsed = parseCSV([
    "date,type,invoice,party,party gstin,total,igst,pos,hsn",
    '18/11/2026,Sales,KA-1,Buyer,29aabcu9603r1zj,"1,180.00",180,29,4820',
    "18/11/2026, INCOME ,KA-2,Walk in,,1180,180,Karnataka,4820",
    "18/11/2026,Sale,KA-3,Walk in,,1180,180,,4820",
    "18/11/2026,Purchase,PU-1,Supplier,29aabcu9603r1zj,1180,180,,4820",
    "18/11/2026,Receipt,RE-1,Company,,100,0,,",
  ].join("\n"));
  assert.deepEqual(parsed.transactions.map((row) => row.direction), ["INCOME", "INCOME", "INCOME", "EXPENSE"]);
  assert.deepEqual(parsed.transactions.map((row) => row.placeOfSupplyCode), ["29", "29", null, null]);
  assert.equal(parsed.transactions[0].buyerGstin, "29AABCU9603R1ZJ");
  assert.equal(parsed.transactions[0].sellerGstin, null);
  assert.equal(parsed.transactions[0].amount, 1000);
  assert.equal(parsed.transactions[0].grandTotal, 1180);
  assert.equal(parsed.errors.length, 1);
  assert.equal(parseCSV("date,type,amount,tax\n18/11/2026,Sale,1000,180").success, false);
  assert.equal(parseCSV("date,type,amount,igst,total\n18/11/2026,Sale,1000,180,1000").success, false);
  for (const invalid of ["I80", "not applicable", "1e3", '"1,80"']) {
    assert.equal(parseCSV(`date,type,amount,igst\n18/11/2026,Sale,1000,${invalid}`).success, false);
  }
  assert.equal(parseCSV('date,type,amount,igst\n18/11/2026,Sale,"₹1,23,456.00",0').transactions[0].amount, 123456);
});

test("Tally skips cancelled and receipt vouchers and respects the sale destination", () => {
  const voucher = (type, extra = "") => `<VOUCHER VCHTYPE="${type}"><DATE>20261118</DATE><AMOUNT>1180</AMOUNT><PLACEOFSUPPLY>Karnataka</PLACEOFSUPPLY>${extra}</VOUCHER>`;
  const result = parseTallyXML(voucher("Receipt") + voucher("Sales", "<ISCANCELLED>Yes</ISCANCELLED>") + voucher("Sales"));
  assert.equal(result.transactions.length, 1);
  assert.equal(result.transactions[0].direction, "INCOME");
  assert.equal(result.transactions[0].placeOfSupplyCode, "29");
});

test("3B keeps reverse charge payable when no 2B credit is confirmed", () => {
  const rcm = { documentType: "TAX_INVOICE", transactionDirection: "EXPENSE", reverseCharge: true, totalIgst: 180, totalCess: 10, itcEligible: true };
  const result = computeGSTR3B([], [rcm], []);
  assert.deepEqual(result.netITC, { cgst: 0, sgst: 0, igst: 0, cess: 0 });
  assert.deepEqual(result.netPayable, { cgst: 0, sgst: 0, igst: 180, cess: 10 });
  assert.deepEqual(result.reverseChargeTax, result.netPayable);
});

test("GSTR-3B gross credit and reversals leave eligible credit intact", () => {
  const subtotal = { documentType: "TAX_INVOICE", supplyType: "INTRA_STATE", reverseCharge: false, totalIgst: 0, totalCess: 0 };
  const sale = { ...subtotal, transactionDirection: "INCOME", subtotal: 10000, totalCgst: 900, totalSgst: 900 };
  const eligible = { ...subtotal, transactionDirection: "EXPENSE", subtotal: 5000, totalCgst: 450, totalSgst: 450, itcEligible: true, itcType: null };
  const blocked = { ...eligible, subtotal: 1000, totalCgst: 90, totalSgst: 90, itcEligible: false, itcBlockedReason: "Blocked under Section 17(5): meals" };
  const unregistered = { ...blocked, itcBlockedReason: "Seller GSTIN missing - unregistered dealer" };
  const result = computeGSTR3B([sale, eligible], [eligible, blocked, unregistered]);
  assert.equal(result.outputTax.taxableValue, 10000);
  assert.equal(result.itcAvailable.total.cgst, 540);
  assert.equal(result.itcReversed.cgst, 90);
  assert.deepEqual(result.netITC, { cgst: 450, sgst: 450, igst: 0, cess: 0 });
  assert.deepEqual(result.netPayable, { cgst: 450, sgst: 450, igst: 0, cess: 0 });
});

test("AY 2026-27 salary at the new-regime rebate threshold", () => {
  const result = computeITR(buildITRInput({
    assessmentYear: "2026-27",
    income: { salary: 1_275_000 },
    ageBracket: "BELOW_60",
    residentialStatus: "RESIDENT",
    computeInterest: false,
  }));
  // New: INR 1,200,000 after standard deduction, with the rebate.
  // Old: INR 180,000 slab tax plus 4% cess without other deductions.
  assert.equal(result.newRegime.taxableSlabIncome, 1_200_000);
  assert.equal(result.newRegime.totalTaxLiability, 0);
  assert.equal(result.oldRegime.taxableSlabIncome, 1_225_000);
  assert.equal(result.oldRegime.totalTaxLiability, 187_200);
});

test("GST subscription splits paise exactly and switches financial year in India", () => {
  const seller = { stateCode: "27" };
  const buyer = { stateCode: "27" };
  const sameState = invoiceAmounts(29900, { seller, buyer, taxRateBps: 1800 });
  const interState = invoiceAmounts(29900, { seller, buyer: { stateCode: "29" }, taxRateBps: 1800 });
  assert.deepEqual(sameState, { taxable: 25339, cgst: 2280, sgst: 2281, igst: 0 });
  assert.deepEqual(interState, { taxable: 25339, cgst: 0, sgst: 0, igst: 4561 });
  assert.equal(financialYear(new Date("2026-03-31T18:29:59Z")), "25-26");
  assert.equal(financialYear(new Date("2026-03-31T18:30:00Z")), "26-27");
});

// Golden AY 2026-27 cases. Expected figures are worked by hand from the Finance
// Act 2025 slabs, not copied from engine output.
const itr = (partial) => computeITR(buildITRInput({ assessmentYear: "2026-27", ...partial }));

test("new regime marginal relief just above the INR 12 lakh rebate ceiling", () => {
  const result = itr({ income: { salary: 1_285_000 } });
  // Taxable 12,10,000: slab tax 61,500, capped at the 10,000 earned above 12 lakh; cess 400.
  assert.equal(result.newRegime.taxableSlabIncome, 1_210_000);
  assert.equal(result.newRegime.totalTaxLiability, 10_400);
  // Old: 12,35,000 taxable -> 12,500 + 1,00,000 + 70,500 = 1,83,000; cess 7,320.
  assert.equal(result.oldRegime.totalTaxLiability, 190_320);
  assert.equal(result.recommended, "new");
});

test("old regime wins with HRA, home loan interest and full Chapter VI-A", () => {
  const result = itr({
    income: { salary: 2_000_000, salaryExemptions: 300_000, homeLoanInterestSelfOccupied: 200_000 },
    deductions: { s80C: 150_000, s80D: 25_000, s80CCD1B: 50_000 },
  });
  // Old: 20L - 3L HRA - 50k std - 2L house loss - 2.25L VI-A = 12,25,000 -> 1,80,000 + 7,200 cess.
  assert.equal(result.oldRegime.taxableSlabIncome, 1_225_000);
  assert.equal(result.oldRegime.totalTaxLiability, 187_200);
  // New: 19,25,000 -> 20k + 40k + 60k + 65k = 1,85,000 + 7,400 cess.
  assert.equal(result.newRegime.taxableSlabIncome, 1_925_000);
  assert.equal(result.newRegime.totalTaxLiability, 192_400);
  assert.equal(result.recommended, "old");
  assert.equal(result.savingsVsOther, 5_200);
});

test("Chapter VI-A claims above statutory caps are cut to the cap", () => {
  const result = itr({ income: { salary: 1_000_000 }, deductions: { s80C: 400_000, s80D: 90_000 } });
  assert.equal(result.oldRegime.chapterVIADeductions, 175_000);
  // 10L - 50k - 1.75L = 7,75,000 -> 12,500 + 55,000 = 67,500 + 2,700 cess.
  assert.equal(result.oldRegime.totalTaxLiability, 70_200);
});

test("senior citizen old-regime slabs and 80TTB", () => {
  const result = itr({ ageBracket: "SENIOR", income: { otherIncome: 600_000 }, deductions: { s80TTB: 50_000 } });
  // 5,50,000 taxable: 5% of 2L above 3L = 10,000; 20% of 50k = 10,000; cess 800.
  assert.equal(result.oldRegime.taxableSlabIncome, 550_000);
  assert.equal(result.oldRegime.totalTaxLiability, 20_800);
  assert.equal(result.newRegime.totalTaxLiability, 0);
});

test("old regime 87A rebate stops at INR 5 lakh", () => {
  assert.equal(itr({ income: { salary: 550_000 } }).oldRegime.totalTaxLiability, 0);
  // 5,10,000 taxable: 12,500 + 2,000 = 14,500, no rebate; cess 580.
  assert.equal(itr({ income: { salary: 560_000 } }).oldRegime.totalTaxLiability, 15_080);
});

test("new regime surcharge with and without marginal relief above INR 50 lakh", () => {
  // 55,00,000 taxable: 3,00,000 up to 24L + 9,30,000 = 12,30,000; 10% surcharge 1,23,000; cess 54,120.
  assert.equal(itr({ income: { salary: 5_575_000 } }).newRegime.totalTaxLiability, 1_407_120);
  // 50,10,000 taxable: 10,83,000 tax; surcharge limited to 7,000 so tax + surcharge = 10,80,000 + 10,000.
  const relief = itr({ income: { salary: 5_085_000 } }).newRegime;
  assert.equal(relief.surcharge, 7_000);
  assert.equal(relief.totalTaxLiability, 1_133_600);
});

test("special-rate capital gains and crypto sit outside the slab rebate", () => {
  // 12L slab income -> 60,000; 112A: (3,25,000 - 1,25,000) x 12.5% = 25,000; no rebate as total income > 12L.
  const gains = itr({ income: { salary: 1_275_000, ltcg112A: 325_000 } }).newRegime;
  assert.equal(gains.specialRateTax, 25_000);
  assert.equal(gains.totalTaxLiability, 88_400);
  // VDA at a flat 30%: 60,000 + 30,000 + 3,600 cess.
  assert.equal(itr({ income: { salary: 1_275_000, vda: 100_000 } }).newRegime.totalTaxLiability, 93_600);
});

test("44AD and 44ADA deemed profit and turnover caps", () => {
  const ad = (grossReceipts, cashReceipts) => computePresumptive({ assessmentYear: "2026-27", scheme: "44AD", grossReceipts, cashReceipts });
  const ada = (grossReceipts, cashReceipts) => computePresumptive({ assessmentYear: "2026-27", scheme: "44ADA", grossReceipts, cashReceipts });
  assert.equal(ad(10_000_000, 0).deemedProfit, 600_000);
  assert.equal(ad(5_000_000, 2_000_000).deemedProfit, 340_000); // 8% of 20L cash + 6% of 30L digital
  assert.equal(ad(29_000_000, 1_000_000).eligible, true); // cash 3.4%: 3 crore cap
  assert.equal(ad(25_000_000, 2_500_000).eligible, false); // cash 10%: 2 crore cap
  assert.equal(ada(4_000_000, 0).deemedProfit, 2_000_000);
  assert.equal(ada(6_000_000, 0).eligible, true); // 75 lakh cap
  assert.equal(ada(6_000_000, 600_000).eligible, false); // 50 lakh cap
});

test("advance tax instalments, threshold and presumptive single instalment", () => {
  assert.equal(computeAdvanceTax(9_999, "2026-27").required, false);
  const regular = computeAdvanceTax(100_000, "2026-27");
  assert.deepEqual(regular.installments.map((i) => i.cumulativeAmount), [15_000, 45_000, 75_000, 100_000]);
  const presumptive = computeAdvanceTax(100_000, "2026-27", { presumptive: true });
  assert.equal(presumptive.installments.at(-1).cumulativeAmount, 100_000);
  assert.ok(presumptive.installments.every((i) => i.dueDate === "03-15" || i.cumulativeAmount === 0));
});

test("GSTR-3B nets inter-state output tax, reverse charge and credit notes", () => {
  const base = { documentType: "TAX_INVOICE", reverseCharge: false, totalCess: 0, itcType: null };
  const igstSale = { ...base, transactionDirection: "INCOME", supplyType: "INTER_STATE", subtotal: 100_000, totalIgst: 18_000, totalCgst: 0, totalSgst: 0 };
  const creditNote = { ...igstSale, documentType: "CREDIT_NOTE", subtotal: 10_000, totalIgst: 1_800 };
  const purchase = { ...base, transactionDirection: "EXPENSE", supplyType: "INTER_STATE", subtotal: 50_000, totalIgst: 9_000, totalCgst: 0, totalSgst: 0, itcEligible: true };
  const rcm = { ...base, transactionDirection: "EXPENSE", supplyType: "INTRA_STATE", reverseCharge: true, subtotal: 20_000, totalIgst: 0, totalCgst: 1_800, totalSgst: 1_800, itcEligible: true };
  const result = computeGSTR3B([igstSale, creditNote], [purchase, rcm]);
  assert.equal(result.outputTax.taxableValue, 90_000);
  assert.equal(result.outputTax.total.igst, 16_200);
  assert.deepEqual(result.reverseChargeTax, { cgst: 1_800, sgst: 1_800, igst: 0, cess: 0 });
  // IGST 16,200 less IGST credit 9,000, CGST 1,800 and SGST 1,800 credit = 3,600; RCM tax is cash.
  assert.deepEqual(result.netPayable, { cgst: 1_800, sgst: 1_800, igst: 3_600, cess: 0 });
  // A sale billed under reverse charge carries no output tax for the supplier.
  assert.equal(computeGSTR3B([{ ...igstSale, reverseCharge: true }], []).outputTax.total.igst, 0);
});

test("GSTR-3B spends IGST credit on CGST and SGST before cash", () => {
  const base = { documentType: "TAX_INVOICE", reverseCharge: false, totalCess: 0, itcType: null };
  const sale = { ...base, transactionDirection: "INCOME", supplyType: "INTRA_STATE", subtotal: 100_000, totalIgst: 0, totalCgst: 9_000, totalSgst: 9_000 };
  const purchase = { ...base, transactionDirection: "EXPENSE", supplyType: "INTER_STATE", subtotal: 80_000, totalIgst: 14_400, totalCgst: 0, totalSgst: 0, itcEligible: true };
  // 14,400 IGST credit against 18,000 of CGST + SGST leaves 3,600 in cash, however it is split.
  const { cgst, sgst, igst } = computeGSTR3B([sale], [purchase]).netPayable;
  assert.equal(cgst + sgst, 3_600);
  assert.equal(igst, 0);
});
