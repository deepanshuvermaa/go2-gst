'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const AY = '2026-27'
const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`

const card = { background: '#ffffff', border: '1px solid #e4e6e3', borderRadius: '16px', padding: '1.25rem', marginBottom: '1.25rem' } as const
const inputStyle = { height: '42px', borderRadius: '10px' } as const
const label = { fontSize: '14px', fontWeight: 500, marginBottom: '2px', display: 'block', color: '#121212' } as const
const hint = { fontSize: '13px', color: '#6b7069', marginBottom: '6px', display: 'block' } as const

// Income & deduction fields grouped for the form.
const INCOME_FIELDS = [
  { key: 'salary', label: 'Salary for the year', hint: 'Total before deductions. It is on your Form 16 from your employer.' },
  { key: 'businessIncome', label: 'Profit from your business or practice', hint: 'Sales minus expenses. Press Fill from my bills to get this from Go2GST.' },
  { key: 'otherIncome', label: 'Interest you earned', hint: 'From savings accounts, FDs and similar. Your bank statement shows it.' },
  { key: 'housePropertyIncome', label: 'Rent you earned from a property', hint: 'After the 30% standard cut and municipal tax. Leave 0 if you rent out nothing.' },
  { key: 'stcg111A', label: 'Profit on shares or equity funds held under a year', hint: 'From the capital gains statement your broker gives you.' },
  { key: 'ltcg112A', label: 'Profit on shares or equity funds held over a year', hint: 'From your broker. The first 1.25 lakh rupees of this is tax free.' },
  { key: 'ltcg112Other', label: 'Profit on selling property or gold held long term', hint: 'Leave 0 if you sold nothing like this.' },
  { key: 'vda', label: 'Profit on crypto', hint: 'Taxed at a flat 30%. Losses cannot be set off.' },
] as const

const DEDUCTION_FIELDS = [
  { key: 's80C', label: 'Tax-saving investments', hint: 'PF, PPF, ELSS, life insurance, school fees for children. Up to 1.5 lakh counts.' },
  { key: 's80CCD1B', label: 'Extra NPS you paid yourself', hint: 'Over and above the 1.5 lakh. Up to 50,000 counts.' },
  { key: 's80CCD2', label: 'NPS your employer paid for you', hint: 'Counts in both systems. Shown on your payslip.' },
  { key: 's80D', label: 'Health insurance for you and your family', hint: 'Up to 25,000 counts (50,000 if you are 60 or older).' },
  { key: 's80DSeniorParents', label: 'Health insurance for parents aged 60+', hint: 'Up to 50,000 counts.' },
  { key: 'homeLoanInterestSelfOccupied', label: 'Home loan interest', hint: 'For the house you live in. Up to 2 lakh counts. Your bank sends a certificate.' },
  { key: 'salaryExemptions', label: 'Tax-free part of HRA and travel allowance', hint: 'Not sure? Use the HRA calculator under Free calculators.' },
  { key: 's80E', label: 'Education loan interest', hint: 'All of the interest counts, no limit.' },
  { key: 's80G', label: 'Donations to approved charities', hint: 'The amount that qualifies, as shown on the receipt.' },
  { key: 's80TTA', label: 'Savings account interest', hint: 'Up to 10,000 counts.' },
] as const

const PREPAID_FIELDS = [
  { key: 'tds', label: 'Tax already cut from your income', hint: 'Called TDS. On your Form 16, or in Form 26AS on the income tax portal.' },
  { key: 'advanceTaxPaid', label: 'Advance tax you paid', hint: 'Tax you paid in instalments during the year.' },
  { key: 'selfAssessmentPaid', label: 'Other tax you already paid', hint: 'Any tax paid after the year ended.' },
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
    <div className="max-w-[820px]">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[30px]">Your income tax return</h1>
      <p className="mt-1 text-[15px] text-[#5f635e]">For April 2025 to March 2026, filed in 2026. Enter what you earned and saved; we work out your tax under both tax systems and tell you which costs less.</p>
      <p style={{ color: '#666', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
        Running your business on Go2GST? Press Fill from my bills and your business profit is filled in for you.
      </p>

      {/* Disclaimer */}
      <div style={{ background: '#fff3cd', borderRadius: '10px', padding: '0.85rem 1rem', marginBottom: '1.25rem', fontSize: '0.8rem', color: '#664d03' }}>
        This is an estimate to help you file. Before filing, compare it with Form 26AS and AIS on the income tax portal: they list the income and tax the government already knows about.
      </div>

      {/* Profile */}
      <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label style={label}>Where did you live this year?</label>
            <select value={residential} onChange={(e) => setResidential(e.target.value)} style={{ ...inputStyle, width: '100%', padding: '0 10px' }}>
              <option value="RESIDENT">In India (most people)</option>
              <option value="RNOR">Recently moved back to India after years abroad</option>
              <option value="NON_RESIDENT">Mostly outside India (NRI)</option>
            </select>
          </div>
          <div>
            <label style={label}>Your age</label>
            <select value={age} onChange={(e) => setAge(e.target.value)} style={{ ...inputStyle, width: '100%', padding: '0 10px' }}>
              <option value="BELOW_60">Below 60</option>
              <option value="SENIOR">60 to 79</option>
              <option value="SUPER_SENIOR">80 or older</option>
            </select>
          </div>
        </div>
        <Button onClick={autofill} disabled={reconLoading} style={{ marginTop: '1rem', background: '#0ca678', color: '#fff', borderRadius: '10px', height: '42px', width: '100%' }}>
          {reconLoading ? 'Reading your bills…' : 'Fill from my bills'}
        </Button>
      </div>

      {/* Reconciliation result */}
      {reconciled && (
        <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
          <strong className="text-[16px]">Filled from your Go2GST records</strong>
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
            <p key={w} style={{ fontSize: '0.78rem', color: '#c92a2a', marginTop: '6px' }}>{w}</p>
          ))}
        </div>
      )}

      {/* Presumptive toggle */}
      <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', fontWeight: 600 }}>
          <input type="checkbox" checked={usePresumptive} onChange={(e) => setUsePresumptive(e.target.checked)} />
          Pay tax on a fixed share of my sales (simpler, no full accounts needed)
        </label>
        {usePresumptive && (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label style={label}>What kind of work?</label>
              <select value={presScheme} onChange={(e) => setPresScheme(e.target.value)} style={{ ...inputStyle, width: '100%', padding: '0 10px' }}>
                <option value="44ADA">Professional (doctor, lawyer, consultant): taxed on 50%</option>
                <option value="44AD">Shop or trading business: taxed on 6% to 8%</option>
              </select>
            </div>
            <div>
              <label style={label}>All money received in the year</label>
              <Input type="number" value={presReceipts} onChange={(e) => setPresReceipts(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={label}>Of which received in cash</label>
              <Input type="number" value={presCash} onChange={(e) => setPresCash(e.target.value)} style={inputStyle} />
            </div>
          </div>
        )}
      </div>

      {/* Income */}
      <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <strong className="text-[16px]">What you earned</strong>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {INCOME_FIELDS.filter((f) => !(usePresumptive && f.key === 'businessIncome')).map((f) => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              <span style={hint}>{f.hint}</span>
              <Input type="number" placeholder="0" value={income[f.key] || ''} onChange={(e) => setIncome((p) => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
        </div>
      </div>

      {/* Deductions */}
      <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <strong className="text-[16px]">What you saved or spent that lowers tax</strong>
        <p style={{ fontSize: '0.78rem', color: '#888', margin: '2px 0 0.75rem' }}>These count only in the old tax system, except NPS your employer paid. Leave blank whatever does not apply.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {DEDUCTION_FIELDS.map((f) => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              <span style={hint}>{f.hint}</span>
              <Input type="number" placeholder="0" value={deductions[f.key] || ''} onChange={(e) => setDeductions((p) => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
        </div>
      </div>

      {/* Prepaid */}
      <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <strong className="text-[16px]">Tax you already paid</strong>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {PREPAID_FIELDS.map((f) => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              <span style={hint}>{f.hint}</span>
              <Input type="number" placeholder="0" value={prepaid[f.key] || ''} onChange={(e) => setPrepaid((p) => ({ ...p, [f.key]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
        </div>
      </div>

      <Button onClick={compute} disabled={loading} style={{ background: '#F6B02A', color: '#121212', borderRadius: '10px', height: '46px', width: '100%', fontSize: '1rem', fontWeight: 600 }}>
        {loading ? 'Working it out…' : 'Work out my tax'}
      </Button>

      {result && result.oldRegime && (
        <div style={{ marginTop: '2rem' }}>
          {/* Regime comparison */}
          <div className="grid gap-4 sm:grid-cols-2">
            {(['old', 'new'] as const).map((rg) => {
              const d = rg === 'old' ? result.oldRegime : result.newRegime
              const isRec = result.recommended === rg
              return (
                <div key={rg} style={{ ...card, marginBottom: 0, border: isRec ? '2px solid #F6B02A' : '2px solid transparent' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <strong style={{ textTransform: 'capitalize' }}>{rg} tax system</strong>
                    {isRec && <Badge style={{ background: '#F6B02A', color: '#121212' }}>Costs you less</Badge>}
                  </div>
                  <p style={{ fontSize: '0.82rem', color: '#555' }}>Income taxed: {inr(d.taxableSlabIncome)}</p>
                  <p style={{ fontSize: '1.35rem', fontWeight: 700, margin: '4px 0' }}>{inr(d.totalWithInterest)}</p>
                  {d.balanceDue > 0 ? <p style={{ fontSize: '0.82rem', color: '#c92a2a' }}>You still need to pay: {inr(d.balanceDue)}</p> : <p style={{ fontSize: '0.82rem', color: '#0ca678' }}>Refund coming to you: {inr(d.refund)}</p>}
                </div>
              )
            })}
          </div>
          <p style={{ fontSize: '0.85rem', color: '#333', margin: '0.75rem 0 1.5rem', background: '#e7f5ff', padding: '0.75rem 1rem', borderRadius: '10px' }}>
            {result.recommendedReason} <strong>You save {inr(result.savingsVsOther)}.</strong>
          </p>

          {/* Form + presumptive */}
          <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
            <strong>Form to file on the portal: <span style={{ color: '#8a5a00' }}>{result.form.form}</span></strong>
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
            <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
              <strong>Advance Tax Schedule</strong>
              <table style={{ width: '100%', fontSize: '0.82rem', marginTop: '0.5rem' }}>
                <thead><tr>{['Instalment', 'Pay by', 'Amount', 'Total so far'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '6px 0', color: '#888' }}>{h}</th>)}</tr></thead>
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
          <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
            <p style={{ fontSize: '0.85rem', marginBottom: '0.75rem' }}>
              {result.reconciled
                ? 'Engine and export totals reconcile to the rupee.'
                : 'Cross-check failed — do NOT file. Recompute.'}
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <a href={`/api/itr/export?ay=${AY}&format=worksheet`} target="_blank" rel="noreferrer">
                <Button style={{ background: '#F6B02A', color: '#121212', borderRadius: '10px', height: '40px' }}>Download summary</Button>
              </a>
              <a href={`/api/itr/export?ay=${AY}&format=json`} target="_blank" rel="noreferrer">
                <Button style={{ background: '#495057', color: '#fff', borderRadius: '10px', height: '40px' }}>Download file for the portal</Button>
              </a>
            </div>
            <p style={{ fontSize: '0.75rem', color: '#888', marginTop: '0.75rem' }}>
              You pay, submit and e-verify on the income-tax portal yourself — we never handle your login, OTP or payment.
            </p>
          </div>

          {/* Assumptions */}
          {result[result.recommended === 'old' ? 'oldRegime' : 'newRegime'].assumptions.length > 0 && (
            <div className="mb-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
              <strong className="text-[15px]">What we assumed</strong>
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
