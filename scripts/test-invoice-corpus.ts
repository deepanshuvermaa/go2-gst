import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { extractInvoice, NotAnInvoiceError } from '../src/lib/extraction-pipeline'
import { AIUnavailableError } from '../src/lib/ai-provider'

type Case = { name: string; document_type: string; extracted: unknown; expected: { itcEligible: boolean; itcType: string | null; supplyType: string; minConfidence: number; warning?: string } }

async function main() {
  const cases = JSON.parse(await readFile(new URL('../fixtures/invoices.json', import.meta.url), 'utf8')) as Case[]
  for (const testCase of cases) {
    const replies = [{ document_type: testCase.document_type, language: "en", confidence: 0.95 }, testCase.extracted]
    const { decision: result, validation } = await extractInvoice("synthetic document", async () => JSON.stringify(replies.shift()))
    assert.equal(replies.length, 0)
    if (testCase.expected.warning) assert.ok(validation.warnings.join(" ").includes(testCase.expected.warning), testCase.name)
    else assert.deepEqual(validation.warnings, [], testCase.name)
    assert.equal(result.itc_eligible, testCase.expected.itcEligible, testCase.name)
    assert.equal(result.itc_type, testCase.expected.itcType, testCase.name)
    assert.equal(result.supply_type, testCase.expected.supplyType, testCase.name)
    assert.ok(result.confidence >= testCase.expected.minConfidence, `${testCase.name}: confidence ${result.confidence}`)
    console.log(`✓ ${testCase.name}: ITC=${result.itc_eligible}, type=${result.itc_type ?? 'blocked'}, supply=${result.supply_type}, confidence=${result.confidence}`)
  }
  for (const document_type of ["bank_statement", "unknown", "receipt", "gstr2b", "salary_slip"]) {
    let calls = 0
    await assert.rejects(extractInvoice("synthetic non-invoice", async () => {
      calls++
      return JSON.stringify({ document_type, language: "en", confidence: 1 })
    }), NotAnInvoiceError)
    assert.equal(calls, 1, "Non-invoices should not trigger a second provider call")
  }
  const invalid = [
    "not json", "{}", '{"totals":{"grand_total":100},"line_items":[null]}',
    '{"totals":{"grand_total":100,"total_igst":"invalid"}}',
    '{"totals":{"grand_total":100},"seller":[]}',
    '{"totals":{"grand_total":100},"line_items":[{"taxable_value":"invalid"}]}',
  ]
  for (const value of invalid) {
    const replies = ['{"document_type":"tax_invoice","language":"en","confidence":1}', value]
    await assert.rejects(extractInvoice("incomplete invoice", async () => replies.shift()!), AIUnavailableError)
  }
  console.log(`${cases.length} invoice fixtures, 5 non-invoices and ${invalid.length} malformed provider replies passed (simulated)`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
