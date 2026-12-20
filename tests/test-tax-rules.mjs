import assert from "node:assert/strict";
import { test } from "node:test";
import { booksShield, classifyBlockedCredit, classifyNotice, classifySpend, imsWindow, looksLikeCapital, purchaseImpact, supplierRisk } from "../src/lib/tax-rules.ts";
import { readBuyScan, readInvoiceText } from "../src/lib/invoice-text.ts";

test("section 17(5) blocks meals and cars, allows laptops", () => {
  assert.equal(classifyBlockedCredit({ category: "food & beverage" }).legalCitation, "CGST Act, Section 17(5)(b)");
  assert.equal(classifyBlockedCredit({ description: "Honda car" }).itcEligible, false);
  assert.equal(classifyBlockedCredit({ description: "Laptop", hsn: "8471", sellerGstinValid: true }).itcEligible, true);
  assert.equal(classifyBlockedCredit({ documentType: "bill_of_supply" }).reasonCode, "NO_TAX_INVOICE");
  assert.equal(classifyBlockedCredit({ documentType: "unknown", description: "Laptop" }).reasonCode, "NO_TAX_INVOICE");
});

test("before you buy uses GST credit and income-tax deduction, not guessed rates", () => {
  const laptop = purchaseImpact({ itemCategory: "laptop", basePrice: 100000, gstRate: 18, businessIncome: 1_800_000, taxRegime: "new", capital: true });
  assert.equal(laptop.gstSaved, 18000);
  assert.ok(laptop.incomeTaxSaved > 0);
  assert.ok(laptop.effectivePrice < 118000);
  const meal = purchaseImpact({ itemCategory: "client dinner", basePrice: 2000, gstRate: 5, businessIncome: 1_200_000, taxRegime: "new" });
  assert.equal(meal.gstSaved, 0);
  assert.equal(meal.credit.itcEligible, false);
  const receipt = purchaseImpact({ itemCategory: "laptop", basePrice: 100000, gstRate: 18, businessIncome: 1_800_000, taxRegime: "new", documentType: "receipt", sellerGstinValid: false, paymentMode: "cash", paidAmount: 118000 });
  assert.equal(receipt.gstSaved, 0);
  const cash = purchaseImpact({ itemCategory: "office supplies", basePrice: 20000, gstRate: 18, businessIncome: 1_800_000, taxRegime: "new", paymentMode: "cash", paidAmount: 23600 });
  assert.equal(cash.incomeTaxSaved, 0);
  assert.match(cash.paymentNote, /Cash above/);
});

test("supplier, IMS, notice and books shield stay deterministic", () => {
  assert.equal(supplierRisk({ missingCredit: 0, mismatches: 0, blockedShare: 0 }).grade, "GREEN");
  assert.equal(supplierRisk({ missingCredit: 3, mismatches: 0, blockedShare: 0 }).grade, "RED");
  assert.equal(classifyNotice("Show cause demand under DRC-07").severity, "DEMAND_NOTICE");
  assert.equal(booksShield({ eligibleItc: 1000, matchedItc: 400, lateFeePaid: 0, healthScore: 90 }).unclaimedItc, 600);
  assert.equal(imsWindow(new Date("2026-12-10T12:00:00+05:30")).daysLeft, 4);
  assert.equal(imsWindow(new Date("2026-12-15T12:00:00+05:30")).daysLeft, 30);
  assert.equal(classifySpend("UPI/SWIGGY lunch", "food_entertainment").kind, "PERSONAL");
  assert.equal(classifySpend("NEFT GST PAYMENT", "gst_payment").kind, "BUSINESS");
});

test("a clear digital invoice can be read without a model", () => {
  const text = [
    "TAX INVOICE",
    "Invoice No: ST-2291",
    "Invoice Date: 14/11/2026",
    "Seller GSTIN 27AABCU9603R1ZN",
    "Taxable value 24000",
    "CGST 2160",
    "SGST 2160",
    "Grand Total 28320",
  ].join("\n");
  const parsed = readInvoiceText(text);
  assert.equal(parsed.complete, true);
  assert.equal(parsed.extraction.invoice_number, "ST-2291");
  assert.equal(parsed.extraction.totals.grand_total, 28320);
  const scanned = readBuyScan(text);
  assert.equal(scanned.itemCategory !== "TAX INVOICE", true);
  const label = readBuyScan("Dell laptop\nMRP 59000\nMade in India");
  assert.equal(label.includesGst, true);
  assert.equal(label.basePrice, 59000);
  assert.equal(label.sellerGstinValid, false);
  assert.equal(label.itemCategory, "Dell laptop");
  assert.equal(looksLikeCapital("Dell laptop"), true);
  assert.equal(looksLikeCapital("office stationery"), false);
});
