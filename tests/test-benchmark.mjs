import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../scripts/benchmark-invoices.mjs", import.meta.url));
function run(input, status) {
  const { status: code, stdout, stderr } = spawnSync(process.execPath, [cli, "-"], {
    input: typeof input === "string" ? input : JSON.stringify(input), encoding: "utf8",
  });
  assert.equal(code, status, stderr);
  assert.doesNotMatch(stdout + stderr, /PRIVATE/i);
  if (status === 2) {
    assert.equal(stdout, "");
    assert.ok(stderr);
    return stderr;
  }
  assert.equal(stderr, "");
  return JSON.parse(stdout);
}

function sample(size = 300) {
  return Array.from({ length: size }, (_, i) => {
    const expected = {
      invoice_number: `INV-${i}`, invoice_date: "2026-08-01",
      seller_gstin: "PRIVATE-SELLER", buyer_gstin: null,
      subtotal: 100.29, total_cgst: 0, total_sgst: 0, total_igst: 18, total_tax: 18, grand_total: 118.29,
    };
    return { id: `PRIVATE-${i}`, expected, actual: { ...expected, seller_gstin: " private-seller " } };
  });
}

test("minimum release sample and inclusive field threshold", () => {
  assert.equal(run(sample(299), 1).passed, false);
  const cases = sample();
  for (const row of cases.slice(0, 15)) row.actual.subtotal = 100.28;
  const report = run(cases, 0);
  assert.equal(report.passed, true);
  assert.deepEqual(report.perField.subtotal, { matched: 285, total: 300, accuracy: 0.95 });
  assert.equal(report.exactInvoices.matched, 285);
  assert.equal(report.perField.seller_gstin.accuracy, 1);
});

test("one regressing field blocks release even with high overall accuracy", () => {
  const cases = sample();
  delete cases[0].actual.total_cgst;
  cases[1].actual.total_cgst = null;
  cases[2].actual.total_cgst = "0";
  cases[3].actual.total_cgst = 0.01;
  for (const row of cases.slice(4, 16)) delete row.actual.total_cgst;
  cases[4].actual.buyer_gstin = "PRIVATE-BUYER";
  const report = run(cases, 1);
  assert.deepEqual(report.regressions, ["total_cgst"]);
  assert.equal(report.perField.total_cgst.matched, 284);
  assert.equal(report.perField.buyer_gstin.matched, 299);
  assert.equal(report.exactInvoices.matched, 284);
});

test("a failed extraction counts against the full sample", () => {
  const cases = sample();
  cases[0].actual = {};
  const report = run(cases, 0);
  assert.equal(report.perField.grand_total.matched, 299);
  assert.equal(report.exactInvoices.total, 300);
});

test("reject duplicate ids and reused invoices under different ids", () => {
  const cases = sample(2);
  cases[1].id = " private-0 ";
  assert.match(run(cases, 2), /duplicate id/);
  cases[1].id = "PRIVATE-1";
  cases[1].expected.invoice_number = " inv-0 ";
  cases[1].expected.invoice_date = "2027-03-31";
  assert.match(run(cases, 2), /duplicate invoice/);
  cases[1].expected.invoice_date = "2027-04-01";
  assert.equal(run(cases, 1).total, 2);
});

test("reject malformed or incomplete labels without leaking input", () => {
  const [row] = sample(1);
  for (const bad of [
    "PRIVATE invalid JSON", [], [null], [{ ...row, id: " " }], [{ ...row, actual: null }],
    [{ ...row, expected: {} }], [{ ...row, actual: { PRIVATE: 4 } }],
    ...[{ invoice_date: "2026-02-30" }, { subtotal: null }, { total_tax: 0.001 }].map(
      (patch) => [{ ...row, expected: { ...row.expected, ...patch } }]),
  ]) run(bad, 2);
});
