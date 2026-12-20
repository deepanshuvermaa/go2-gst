import { readFileSync } from "node:fs";

const minimumCases = 300;
const minimumAccuracy = 0.95;
const identifiers = ["invoice_number", "invoice_date", "seller_gstin", "buyer_gstin"];
const amounts = ["subtotal", "total_cgst", "total_sgst", "total_igst", "total_tax", "grand_total"];
const fields = [...identifiers, ...amounts];
const normalize = (value) => typeof value === "string" ? value.trim().toUpperCase() : "";
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// Compare integer paise without accepting extra fractional digits or coercing null to zero.
function paise(value) {
  if (!Number.isFinite(value)) return undefined;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && cents / 100 === value ? cents : undefined;
}

function validExpected(field, value) {
  if (amounts.includes(field)) return paise(value) !== undefined;
  if (field === "buyer_gstin" && value === null) return true;
  if (!normalize(value)) return false;
  if (field !== "invoice_date") return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

function matches(field, expected, actual) {
  if (amounts.includes(field)) return paise(expected) === paise(actual);
  if (expected === null) return actual == null;
  return normalize(expected) === normalize(actual);
}

function benchmark(cases) {
  if (!Array.isArray(cases) || !cases.length) throw new Error("Expected a nonempty JSON array.");
  const ids = new Set();
  const invoices = new Set();
  const counts = Object.fromEntries(fields.map((field) => [field, 0]));
  let exact = 0;
  for (const [index, row] of cases.entries()) {
    const fail = (reason) => { throw new Error(`Case ${index + 1}: ${reason}`); };
    if (!record(row) || !record(row.expected) || !record(row.actual) ||
        Object.keys(row).some((key) => !["id", "expected", "actual"].includes(key))) {
      fail("expected id, expected and actual.");
    }
    const { expected, actual } = row;
    const id = normalize(row.id);
    if (!id || ids.has(id)) fail("missing or duplicate id.");
    ids.add(id);
    if ([...Object.keys(expected), ...Object.keys(actual)].some((key) => !fields.includes(key))) {
      fail("unrecognized field; see docs/benchmark.md.");
    }
    for (const field of fields) {
      if (!validExpected(field, expected[field])) fail(`missing or invalid expected ${field}.`);
    }
    // Invoice series can restart in April, at the start of the Indian financial year.
    const [year, month] = expected.invoice_date.split("-").map(Number);
    const key = JSON.stringify([normalize(expected.seller_gstin), normalize(expected.invoice_number),
      month < 4 ? year - 1 : year]);
    if (invoices.has(key)) fail("duplicate invoice.");
    invoices.add(key);

    let perfect = true;
    for (const field of fields) {
      if (matches(field, expected[field], actual[field])) counts[field]++;
      else perfect = false;
    }
    if (perfect) exact++;
  }

  const total = cases.length;
  const metric = (matched) => ({ matched, total, accuracy: matched / total });
  const perField = Object.fromEntries(fields.map((field) => [field, metric(counts[field])]));
  const regressions = fields.filter((field) => perField[field].accuracy < minimumAccuracy);
  return {
    passed: total >= minimumCases && regressions.length === 0,
    minimumCases, minimumAccuracy, total, regressions, perField, exactInvoices: metric(exact),
  };
}

const [source, ...extra] = process.argv.slice(2);
if (!source || extra.length || (source !== "-" && !source.endsWith(".json"))) {
  console.error("Usage: node scripts/benchmark-invoices.mjs <cases.json|->");
  process.exitCode = 2;
} else {
  try {
    const cases = JSON.parse(readFileSync(source === "-" ? 0 : source, "utf8").replace(/^\uFEFF/, ""));
    const report = benchmark(cases);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.passed ? 0 : 1;
  } catch (error) {
    // Parser and filesystem errors can include private values and paths.
    console.error(error instanceof SyntaxError || error.code ? "Cannot read benchmark JSON." : error.message);
    process.exitCode = 2;
  }
}
