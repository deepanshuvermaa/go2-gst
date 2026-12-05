'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const AY = '2026-27'
const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`

const card = { background: '#eef2fb', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.25rem' } as const
const inputStyle = { height: '42px', borderRadius: '10px' } as const
const label = { fontSize: '0.8rem', marginBottom: '4px', display: 'block', color: '#333' } as const

// Income & deduction fields grouped for the form.
const INCOME_FIELDS = [
  { key: 'salary', label: 'Gross Salary (Form 16)' },
  { key: 'businessIncome', label: 'Business/Professional Income (net)' },
  { key: 'otherIncome', label: 'Interest / Other Income' },
  { key: 'housePropertyIncome', label: 'House Property Income (net)' },
  { key: 'stcg111A', label: 'STCG — Listed Equity (111A)' },
  { key: 'ltcg112A', label: 'LTCG — Listed Equity (112A, gross)' },
  { key: 'ltcg112Other', label: 'LTCG — Property/Other (112)' },
  { key: 'vda', label: 'Crypto / VDA gains (115BBH)' },
] as const

const DEDUCTION_FIELDS = [
  { key: 's80C', label: '80C (max ₹1.5L)' },
  { key: 's80CCD1B', label: '80CCD(1B) NPS (max ₹50k)' },
  { key: 's80CCD2', label: '80CCD(2) Employer NPS (both regimes)' },
  { key: 's80D', label: '80D Health Insurance (self)' },
  { key: 's80DSeniorParents', label: '80D Parents (senior)' },
  { key: 'homeLoanInterestSelfOccupied', label: '24(b) Home-Loan Interest (max ₹2L)' },
  { key: 'salaryExemptions', label: 'HRA / LTA Exemption' },
  { key: 's80E', label: '80E Education-Loan Interest' },
  { key: 's80G', label: '80G Donations' },
  { key: 's80TTA', label: '80TTA Savings Interest (max ₹10k)' },
] as const

const PREPAID_FIELDS = [
  { key: 'tds', label: 'TDS Deducted' },
  { key: 'advanceTaxPaid', label: 'Advance Tax Paid' },
  { key: 'selfAssessmentPaid', label: 'Self-Assessment Tax Paid' },
] as const

type RegimeResult = {
  regime: string
  taxableSlabIncome: number
  totalTaxLiability: number
  totalWithInterest: number
  balanceDue: number
  refund: number
  assumptions: string[]
}

type ComputeResponse = {
  assessmentYear: string
  oldRegime: RegimeResult
  newRegime: RegimeResult
  recommended: 'old' | 'new'
  recommendedReason: string
  savingsVsOther: number
  form: { form: string; reasons: string[]; blockers: string[] }
  presumptive: { recommendation: string; deemedProfit: number; eligible: boolean } | null
  advanceTax: {
    required: boolean
    note: string
    installments: { label: string; dueDateLabel: string; installmentAmount: number; cumulativeAmount: number }[]
    nextDue: { label: string; dueDateLabel: string; amount: number } | null
  }
  reconciled: boolean
  saved?: boolean
}

type Reconciled = {
  businessReceipts: number
  businessExpenses: number
  netBusinessProfit: number
  interestIncome: number
  tdsCredit: number
  sources: { head: string; amount: number; note: string }[]
  gaps: string[]
  warnings: string[]
}

export default function ITRPage() {
  const [income, setIncome] = useState<Record<string, string>>({})
  const [deductions, setDeductions] = useState<Record<string, string>>({})
  const [prepaid, setPrepaid] = useState<Record<string, string>>({})
  const [residential, setResidential] = useState('RESIDENT')
  const [age, setAge] = useState('BELOW_60')
  const [usePresumptive, setUsePresumptive] = useState(false)
  const [presScheme, setPresScheme] = useState('44ADA')
  const [presReceipts, setPresReceipts] = useState('')
  const [presCash, setPresCash] = useState('')

  const [reconciled, setReconciled] = useState<Reconciled | null>(null)
  const [result, setResult] = useState<ComputeResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [reconLoading, setReconLoading] = useState(false)
  const [remindersOn, setRemindersOn] = useState(false)

  const num = (o: Record<string, string>, k: string) => Number(o[k] || 0)

  async function autofill() {
    setReconLoading(true)
    try {
      const res = await fetch('/api/itr/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assessmentYear: AY }),
      })
      const data: Reconciled = await res.json()
      setReconciled(data)
      // Prefill: business income (net profit), interest, TDS. Presumptive receipts too.
      setIncome((p) => ({
        ...p,
        businessIncome: String(Math.max(0, Math.round(data.netBusinessProfit))),
        otherIncome: String(Math.round(data.interestIncome)),
      }))
      setPrepaid((p) => ({ ...p, tds: String(Math.round(data.tdsCredit)) }))
      setPresReceipts(String(Math.round(data.businessReceipts)))
    } finally {
      setReconLoading(false)
    }
  }

  async function compute() {
    setLoading(true)
    try {
      const body: Record<string, unknown> = {
        assessmentYear: AY,
        residentialStatus: residential,
        ageBracket: age,
        income: Object.fromEntries(INCOME_FIELDS.map((f) => [f.key, num(income, f.key)])),
        deductions: Object.fromEntries(DEDUCTION_FIELDS.map((f) => [f.key, num(deductions, f.key)])),
        prepaid: Object.fromEntries(PREPAID_FIELDS.map((f) => [f.key, num(prepaid, f.key)])),
        persist: true,
      }
      if (usePresumptive) {
        body.presumptive = {
          scheme: presScheme,
          grossReceipts: Number(presReceipts || 0),
          cashReceipts: Number(presCash || 0),
        }
        // presumptive sets business income server-side; clear manual field
        ;(body.income as Record<string, number>).businessIncome = 0
      }
      const res = await fetch('/api/itr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      setResult(await res.json())
    } finally {
      setLoading(false)
    }
  }

  async function toggleReminders(on: boolean) {
    setRemindersOn(on)
    await fetch(`/api/itr/${AY}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remindersEnabled: on }),
    })
  }

  return (
    <div style={{ background: '#fcfcfc', minHeight: '100vh', padding: '2rem', maxWidth: '780px' }}>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.25rem' }}>ITR Preparation — AY {AY}</h1>
      <p className="text-sm text-slate-600">Review this draft against your tax records before filing on the income tax portal.</p>
      <p style={{ color: '#666', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
        Auto-fills from your GST data, computes both regimes correctly, picks your form, and builds a filing worksheet.
      </p>

      {/* Disclaimer */}
      <div style={{ background: '#fff3cd', borderRadius: '10px', padding: '0.85rem 1rem', marginBottom: '1.25rem', fontSize: '0.8rem', color: '#664d03' }}>
        ⚠️ Automated estimate, not professional tax advice. Reconcile every figure with Form 26AS / AIS before filing. You remain responsible for the return.
      </div>

      {/* Profile */}
      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div>
            <label style={label}>Residential Status</label>
            <select value={residential} onChange={(e) => setResidential(e.target.value)} style={{ ...inputStyle, width: '100%', padding: '0 10px' }}>
              <option value="RESIDENT">Resident</option>
              <option value="RNOR">Resident (RNOR)</option>
              <option value="NON_RESIDENT">Non-Resident</option>
            </select>
          </div>
          <div>
            <label style={label}>Age Bracket</label>
            <select value={age} onChange={(e) => setAge(e.target.value)} style={{ ...inputStyle, width: '100%', padding: '0 10px' }}>
              <option value="BELOW_60">Below 60</option>
              <option value="SENIOR">Senior (60–80)</option>
              <option value="SUPER_SENIOR">Super Senior (80+)</option>
            </select>
          </div>
        </div>
        <Button onClick={autofill} disabled={reconLoading} style={{ marginTop: '1rem', background: '#0ca678', color: '#fff', borderRadius: '10px', height: '42px', width: '100%' }}>
          {reconLoading ? 'Reading your GST data…' : '⚡ Auto-fill income from my GST data'}
        </Button>
      </div>

      {/* Reconciliation result */}
      {reconciled && (
        <div style={card}>
          <strong style={{ fontSize: '0.95rem' }}>Sourced from your data</strong>
          <table style={{ width: '100%', fontSize: '0.82rem', marginTop: '0.5rem' }}>
            <tbody>
              {reconciled.sources.map((s) => (
                <tr key={s.head}><td style={{ padding: '4px 0', color: '#555' }}>{s.head}</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{inr(s.amount)}</td></tr>
              ))}
            </tbody>
          </table>
          {reconciled.gaps.length > 0 && (
            <div style={{ marginTop: '0.75rem', fontSize: '0.8rem', color: '#664d03' }}>
              <strong>You still need to enter:</strong>
              <ul style={{ paddingLeft: '18px', marginTop: '4px' }}>{reconciled.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            </div>
          )}
          {reconciled.warnings.map((w) => (
            <p key={w} style={{ fontSize: '0.78rem', color: '#c92a2a', marginTop: '6px' }}>⚠️ {w}</p>
          ))}
        </div>
      )}

      {/* Presumptive toggle */}
      <div style={card}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', fontWeight: 600 }}>
          <input type="checkbox" checked={usePresumptive} onChange={(e) => setUsePresumptive(e.target.checked)} />
          Use presumptive taxation (44AD / 44ADA)
        </label>
        {usePresumptive && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
            <div>
              <label style={label}>Scheme</label>
              <select value={presScheme} onChange={(e) => setPresScheme(e.target.value)} style={{ ...inputStyle, width: '100%', padding: '0 10px' }}>
                <option value="44ADA">44ADA (Profession, 50%)</option>
                <option value="44AD">44AD (Business, 6/8%)</option>
              </select>
            </div>
            <div>
              <label style={label}>Gross Receipts</label>
              <Input type="number" value={presReceipts} onChange={(e) => setPresReceipts(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={label}>Cash Receipts</label>
              <Input type="number" value={presCash} onChange={(e) => setPresCash(e.target.value)} style={inputStyle} />
            </div>
          </div>
        )}
      </div>

      {/* Income */}
      <div style={card}>
        <strong style={{ fontSize: '0.95rem' }}>Income</strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.9rem', marginTop: '0.75rem' }}>
          {INCOME_FIELDS.filter((f) => !(usePresumptive && f.key === 'businessIncome')).map((f) => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              <Input type="number" placeholder="0" value={income[f.key] || ''} onChange={(e) => setIncome((p) => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
        </div>
      </div>

      {/* Deductions */}
      <div style={card}>
        <strong style={{ fontSize: '0.95rem' }}>Deductions (old regime)</strong>
        <p style={{ fontSize: '0.78rem', color: '#888', margin: '2px 0 0.75rem' }}>These only reduce tax in the old regime — except 80CCD(2), which counts in both.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.9rem' }}>
          {DEDUCTION_FIELDS.map((f) => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              <Input type="number" placeholder="0" value={deductions[f.key] || ''} onChange={(e) => setDeductions((p) => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
        </div>
      </div>

      {/* Prepaid */}
      <div style={card}>
        <strong style={{ fontSize: '0.95rem' }}>Taxes Already Paid</strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.9rem', marginTop: '0.75rem' }}>
          {PREPAID_FIELDS.map((f) => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              <Input type="number" placeholder="0" value={prepaid[f.key] || ''} onChange={(e) => setPrepaid((p) => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
        </div>
      </div>

      <Button onClick={compute} disabled={loading} style={{ background: '#3b5bdb', color: '#fff', borderRadius: '10px', height: '46px', width: '100%', fontSize: '1rem', fontWeight: 600 }}>
        {loading ? 'Computing…' : 'Compute Tax & Build Worksheet'}
      </Button>

      {result && result.oldRegime && (
        <div style={{ marginTop: '2rem' }}>
          {/* Regime comparison */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            {(['old', 'new'] as const).map((rg) => {
              const d = rg === 'old' ? result.oldRegime : result.newRegime
              const isRec = result.recommended === rg
              return (
                <div key={rg} style={{ ...card, marginBottom: 0, border: isRec ? '2px solid #3b5bdb' : '2px solid transparent' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <strong style={{ textTransform: 'capitalize' }}>{rg} Regime</strong>
                    {isRec && <Badge style={{ background: '#3b5bdb', color: '#fff' }}>Recommended</Badge>}
                  </div>
                  <p style={{ fontSize: '0.82rem', color: '#555' }}>Taxable: {inr(d.taxableSlabIncome)}</p>
                  <p style={{ fontSize: '1.35rem', fontWeight: 700, margin: '4px 0' }}>{inr(d.totalWithInterest)}</p>
                  {d.balanceDue > 0 ? <p style={{ fontSize: '0.82rem', color: '#c92a2a' }}>Balance due: {inr(d.balanceDue)}</p> : <p style={{ fontSize: '0.82rem', color: '#0ca678' }}>Refund: {inr(d.refund)}</p>}
                </div>
              )
            })}
          </div>
          <p style={{ fontSize: '0.85rem', color: '#333', margin: '0.75rem 0 1.5rem', background: '#e7f5ff', padding: '0.75rem 1rem', borderRadius: '10px' }}>
            💡 {result.recommendedReason} <strong>You save {inr(result.savingsVsOther)}.</strong>
          </p>

          {/* Form + presumptive */}
          <div style={card}>
            <strong>Recommended form: <span style={{ color: '#3b5bdb' }}>{result.form.form}</span></strong>
            <ul style={{ fontSize: '0.82rem', color: '#555', paddingLeft: '18px', marginTop: '6px' }}>
              {result.form.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
            {result.form.blockers.length > 0 && (
              <p style={{ fontSize: '0.78rem', color: '#888', marginTop: '4px' }}>Why not a simpler form: {result.form.blockers.join('; ')}</p>
            )}
            {result.presumptive && (
              <p style={{ fontSize: '0.82rem', color: '#333', marginTop: '8px' }}>{result.presumptive.recommendation}</p>
            )}
          </div>

          {/* Advance tax */}
          {result.advanceTax.required && (
            <div style={card}>
              <strong>Advance Tax Schedule</strong>
              <table style={{ width: '100%', fontSize: '0.82rem', marginTop: '0.5rem' }}>
                <thead><tr>{['Installment', 'Due', 'Amount', 'Cumulative'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '6px 0', color: '#888' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {result.advanceTax.installments.map((i) => (
                    <tr key={i.label}><td style={{ padding: '5px 0' }}>{i.label}</td><td>{i.dueDateLabel}</td><td>{inr(i.installmentAmount)}</td><td>{inr(i.cumulativeAmount)}</td></tr>
                  ))}
                </tbody>
              </table>
              {result.advanceTax.nextDue && (
                <p style={{ fontSize: '0.82rem', color: '#c92a2a', marginTop: '6px' }}>Next due: {inr(result.advanceTax.nextDue.amount)} by {result.advanceTax.nextDue.dueDateLabel}</p>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', marginTop: '0.75rem' }}>
                <input type="checkbox" checked={remindersOn} onChange={(e) => toggleReminders(e.target.checked)} />
                Send me Telegram reminders before each installment
              </label>
            </div>
          )}

          {/* Cross-check + downloads */}
          <div style={card}>
            <p style={{ fontSize: '0.85rem', marginBottom: '0.75rem' }}>
              {result.reconciled
                ? '✅ Engine and export totals reconcile to the rupee.'
                : '⛔ Cross-check failed — do NOT file. Recompute.'}
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <a href={`/api/itr/export?ay=${AY}&format=worksheet`} target="_blank" rel="noreferrer">
                <Button style={{ background: '#3b5bdb', color: '#fff', borderRadius: '10px', height: '40px' }}>Download Worksheet</Button>
              </a>
              <a href={`/api/itr/export?ay=${AY}&format=json`} target="_blank" rel="noreferrer">
                <Button style={{ background: '#495057', color: '#fff', borderRadius: '10px', height: '40px' }}>Download Portal JSON</Button>
              </a>
            </div>
            <p style={{ fontSize: '0.75rem', color: '#888', marginTop: '0.75rem' }}>
              You pay, submit and e-verify on the income-tax portal yourself — we never handle your login, OTP or payment.
            </p>
          </div>

          {/* Assumptions */}
          {result[result.recommended === 'old' ? 'oldRegime' : 'newRegime'].assumptions.length > 0 && (
            <div style={card}>
              <strong style={{ fontSize: '0.9rem' }}>Assumptions applied</strong>
              <ul style={{ fontSize: '0.8rem', color: '#555', paddingLeft: '18px', marginTop: '6px' }}>
                {result[result.recommended === 'old' ? 'oldRegime' : 'newRegime'].assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
