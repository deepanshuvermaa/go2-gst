import assert from "node:assert/strict";
import { test } from "node:test";
import { gst, hra, gratuity, gstLateFee, incomeTax, takeHome } from "../src/lib/calculators.ts";

test("GST added to and removed from a price", () => {
  assert.deepEqual(gst({ amount: 1000, rate: 18, includesGst: false, interstate: false }), { base: 1000, tax: 180, total: 1180, igst: 0, cgst: 90, sgst: 90 });
  const removed = gst({ amount: 1180, rate: 18, includesGst: true, interstate: true });
  assert.equal(removed.base, 1000); assert.equal(removed.igst, 180); assert.equal(removed.cgst, 0);
});

test("HRA exemption is the least of the three limits", () => {
  // basic 6L, HRA 3L, rent 2.4L, metro: limits 3L, 1.8L, 3L -> 1.8L exempt
  assert.equal(hra({ basic: 600000, hraReceived: 300000, rentPaid: 240000, metro: true }).exempt, 180000);
  // rent below 10% of salary -> nothing exempt
  assert.equal(hra({ basic: 600000, hraReceived: 300000, rentPaid: 50000, metro: false }).exempt, 0);
});

test("gratuity under the Act rounds 6+ months up and caps the tax-free part", () => {
  const g = gratuity({ monthlyBasic: 52000, years: 7, months: 7, coveredByAct: true });
  assert.equal(g.serviceYears, 8); assert.equal(g.amount, 240000); assert.equal(g.taxable, 0);
  assert.equal(gratuity({ monthlyBasic: 60000, years: 7, months: 7, coveredByAct: false }).amount, 210000);
  assert.equal(gratuity({ monthlyBasic: 52000, years: 4, months: 11, coveredByAct: true }).eligible, false);
  assert.equal(gratuity({ monthlyBasic: 1000000, years: 30, months: 0, coveredByAct: true }).taxable, 15307692.31);
});

test("GST late fee is capped by turnover and nil returns pay less", () => {
  assert.equal(gstLateFee({ daysLate: 10, nilReturn: false, turnover: 1e7, taxPaidLate: 0 }).lateFee, 500);
  assert.equal(gstLateFee({ daysLate: 100, nilReturn: false, turnover: 1e7, taxPaidLate: 0 }).lateFee, 2000);
  assert.equal(gstLateFee({ daysLate: 100, nilReturn: true, turnover: 1e9, taxPaidLate: 0 }).lateFee, 500);
  assert.equal(gstLateFee({ daysLate: 365, nilReturn: false, turnover: 1e8, taxPaidLate: 100000 }).interest, 18000);
});

test("income tax: ₹12.75 lakh salary pays nothing in the new regime", () => {
  const t = incomeTax({ salary: 1275000 });
  assert.equal(t.newTax, 0); assert.equal(t.better, "new"); assert.ok(t.oldTax > 0);
});

test("take-home pay adds up", () => {
  const p = takeHome({ ctc: 1200000 });
  assert.equal(p.employeePf, 21600);
  assert.equal(p.yearly, p.gross - p.employeePf - p.professionalTax - p.incomeTax);
  assert.ok(p.monthly > 80000 && p.monthly < 100000, String(p.monthly));
});
