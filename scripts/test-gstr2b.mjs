import assert from "node:assert/strict";
import { test } from "node:test";
import { amountInPaise, parseGstr2b, reconcileStatement } from "../src/lib/gstr2b.ts";
import { currentIndianMonth } from "../src/lib/reporting-period.ts";

const recipient = "27AAACR5055K1Z7";
const supplier = "29AAACR5055K1Z3";
const invoice = (inum, txval = 100, igst = 18, dt = "25-01-2026") => ({ inum, dt, txval, igst, itcavl: "Y" });
const fixture = (docdata) => ({ data: { gstin: recipient, rtnprd: "022026", docdata } });

test("defaults to the Indian reporting month across the UTC date boundary", () => {
  assert.equal(currentIndianMonth(new Date("2026-01-31T18:29:59Z")), "2026-01");
  assert.equal(currentIndianMonth(new Date("2026-01-31T18:30:00Z")), "2026-02");
});

test("parses invoice line totals, credit notes, and supported portal dates exactly", () => {
  const result = parseGstr2b(fixture({
    b2b: [{ ctin: supplier, inv: [{ inum: " jan/01 ", dt: "25/01/2026", itms: [{ itm_det: { txval: "45.10", iamt: "8.12" } }, { itm_det: { txval: 54.9, iamt: "9.88" } }] }] }],
    cdnr: [{ ctin: supplier, nt: [{ nt_num: "CN-01", nt_dt: "2026-02-15", ntty: "C", txval: 100, igst: 18 }] }],
  }));
  assert.equal(result.period, "2026-02");
  assert.equal(result.documents[0].reference, "JAN/01");
  assert.deepEqual(result.documents[0].amounts, { taxable: 10000, cgst: 0, sgst: 0, igst: 1800, cess: 0 });
  assert.equal(result.documents[1].amounts.igst, -1800);
  assert.equal(amountInPaise("199.99"), 19999);
  assert.throws(() => parseGstr2b(fixture({ b2b: [{ ctin: supplier, inv: [invoice("WRONG", 100, 18, "31-02-2026")] }] })), /invalid document/);
});

test("matches late invoices, flags duplicates and amendments, and limits exposure to the selected month", () => {
  const statement = parseGstr2b(fixture({
    b2b: [{ ctin: supplier, inv: [invoice("JAN-1"), invoice("JAN-DIFFERENT", 95, 17.1), invoice("PORTAL-ONLY"), invoice("DIFFERENT", 95, 17.1, "20-02-2026")] }],
    b2ba: [{ ctin: supplier, inv: [invoice("AMENDMENT", 99, 17.82)] }],
  }));
  const makeBook = (reference, date, extra = {}) => ({
    gstin: supplier, reference, date, kind: "invoice",
    amounts: { taxable: 10000, cgst: 0, sgst: 0, igst: 1800, cess: 0 },
    eligible: true, reverseCharge: false, ...extra,
  });
  const books = [
    makeBook("JAN-1", "2026-01-25"), makeBook("JAN-DIFFERENT", "2026-01-25"), makeBook("OLD", "2026-01-25"),
    makeBook("MISSING", "2026-02-01"), makeBook("DIFFERENT", "2026-02-20"),
    makeBook("DUP", "2026-02-01"), makeBook("DUP", "2026-02-02"),
    makeBook("RCM", "2026-02-01", { reverseCharge: true }),
  ];
  const result = reconcileStatement(statement, books);
  assert.deepEqual(result.counts, { matched: 1, mismatch: 2, missing_in_books: 1, missing_in_2b: 2, review: 2 });
  assert.equal(result.estimatedExposure, 1890);
  assert.equal(result.vendors[0].estimatedExposure, 1890);
  assert.equal(reconcileStatement({ ...statement, excluded: ["impg"] }, books).estimatedExposure, 0);
});
