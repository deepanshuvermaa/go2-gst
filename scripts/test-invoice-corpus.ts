import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { decideITC } from '../src/lib/extraction-pipeline'

type Case = { name: string; document_type: string; extracted: any; expected: { itcEligible: boolean; itcType: string | null; supplyType: string; minConfidence: number } }

async function main() {
  const cases = JSON.parse(await readFile(new URL('../fixtures/invoices.json', import.meta.url), 'utf8')) as Case[]
  for (const testCase of cases) {
    const result = decideITC(testCase.extracted, testCase.document_type, [])
    assert.equal(result.itc_eligible, testCase.expected.itcEligible, testCase.name)
    assert.equal(result.itc_type, testCase.expected.itcType, testCase.name)
    assert.equal(result.supply_type, testCase.expected.supplyType, testCase.name)
    assert.ok(result.confidence >= testCase.expected.minConfidence, `${testCase.name}: confidence ${result.confidence}`)
    console.log(`✓ ${testCase.name}: ITC=${result.itc_eligible}, type=${result.itc_type ?? 'blocked'}, supply=${result.supply_type}, confidence=${result.confidence}`)
  }
  console.log(`=== RESULTS: ${cases.length} invoice fixtures passed ===`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
