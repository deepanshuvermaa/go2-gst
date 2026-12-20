'use client'

import { useState, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageIntro } from '@/components/page-intro'

const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`

interface Txn {
  date: string; description: string; debit: number | null; credit: number | null
  balance: number; category: string; categoryConfidence: number; balanceVerified: boolean
  spend?: { kind: 'PERSONAL' | 'BUSINESS' | 'CHECK'; reason: string }
}
interface Result {
  ok?: boolean
  needsPassword?: boolean
  wrongPassword?: boolean
  isScanned?: boolean
  error?: string
  saved?: boolean
  saveWarning?: string | null
  bankName: string
  accountNumber: string
  period: { from: string; to: string }
  transactions: Txn[]
  reconciliation: {
    statementBalanced: boolean; openingBalance: number; closingBalance: number
    computedClosing: number; difference: number; rowsVerified: number; rowsFlagged: number; confidence: number
  }
  summary: { totalDebit: number; totalCredit: number; transactionCount: number; interestIncome: number; tdsDebits: number }
}

const card = { background: '#fff6df', borderRadius: 14, padding: 20, marginBottom: 20 } as const

export default function BankStatementsPage() {
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [askPassword, setAskPassword] = useState(false)
  const [save, setSave] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const upload = async () => {
    if (!file) return
    setLoading(true); setNotice(null)
    const fd = new FormData()
    fd.append('file', file)
    if (password) fd.append('password', password)
    fd.append('save', String(save))
    try {
      const res = await fetch('/api/bank-statement', { method: 'POST', body: fd })
      const data: Result = await res.json()
      if (data.needsPassword) { setAskPassword(true); setNotice('This PDF is password-protected. Enter the password and upload again.'); setResult(null); return }
      if (data.wrongPassword) { setAskPassword(true); setNotice('Incorrect password. Please re-enter and try again.'); setResult(null); return }
      if (data.isScanned) { setNotice(data.error || 'This looks like a scanned PDF. Please upload the digital e-statement or a CSV export.'); setResult(null); return }
      if (data.error && !data.ok) { setNotice(data.error); setResult(null); return }
      setAskPassword(false)
      setResult(data)
    } catch {
      setNotice('Something went wrong while parsing. Try again or use a CSV export.')
    } finally {
      setLoading(false)
    }
  }

  const onDrop = (e: React.DragEvent) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) { setFile(f); setResult(null) } }

  const rc = result?.reconciliation

  return (
    <div style={{ maxWidth: 860 }}>
      <PageIntro
        id="bank"
        title="Bank statements"
        summary="Upload your bank statement for the year. We read every line, check that the balance adds up, and pick out the interest you earned and any tax the bank already cut. Both go into your income tax return automatically."
        steps={[
          "Open your bank's net banking and download the statement for 1 April to 31 March.",
          "Choose PDF or CSV. A photo or scan will not work, because the text cannot be read.",
          "Upload it here. If the PDF has a password, it is usually your PAN or date of birth; your bank's email says which.",
          "Keep Save to my account ticked, so the interest and tax fill into your income tax return.",
        ]}
        question="Which bank statement do I need for my income tax return and how do I download it?"
      />

      {/* Upload */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        style={{ background: dragging ? '#fff6df' : '#fff', border: `2px dashed ${dragging ? '#F6B02A' : '#ccc'}`, borderRadius: 14, padding: 40, textAlign: 'center', cursor: 'pointer', marginBottom: 16 }}
      >
        <input ref={inputRef} type="file" accept=".pdf,.csv" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null) }} />
        <p style={{ color: '#555', margin: 0 }}>{file ? `${file.name}` : 'Drop your statement here, or tap to choose a PDF or CSV file'}</p>
      </div>

      {askPassword && (
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, color: '#333', display: 'block', marginBottom: 4 }}>Statement password</label>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Usually your PAN or date of birth" style={{ height: 42, borderRadius: 10, maxWidth: 320 }} />
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Save to my account (fills my income tax return)
        </label>
        <Button onClick={upload} disabled={!file || loading} style={{ background: '#F6B02A', color: '#121212', borderRadius: 10, height: 42, padding: '0 24px' }}>
          {loading ? 'Reading your statement' : 'Read my statement'}
        </Button>
      </div>

      {notice && (
        <div style={{ ...card, background: '#fff3cd', color: '#664d03', fontSize: 13.5 }}>{notice}</div>
      )}

      {result && result.ok && result.saveWarning && (
        <div style={{ ...card, background: '#fff3cd', color: '#664d03', fontSize: 13 }}>{result.saveWarning}</div>
      )}

      {result && result.ok && rc && (
        <>
          {/* Reconciliation verdict */}
          <div style={{ ...card, background: rc.statementBalanced ? '#ebfbee' : '#fff4e6', border: `1.5px solid ${rc.statementBalanced ? '#40c057' : '#ff922b'}` }}>
            <strong style={{ fontSize: 15 }}>
              {rc.statementBalanced ? 'Every line checks out. The balance adds up.' : 'Some lines do not add up. Check the highlighted rows.'}
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginTop: 12, fontSize: 13 }}>
              <div><div style={{ color: '#888' }}>Balance at start</div><strong>{inr(rc.openingBalance)}</strong></div>
              <div><div style={{ color: '#888' }}>Balance at end (bank)</div><strong>{inr(rc.closingBalance)}</strong></div>
              <div><div style={{ color: '#888' }}>Balance at end (our count)</div><strong>{inr(rc.computedClosing)}</strong></div>
              <div><div style={{ color: '#888' }}>Difference</div><strong style={{ color: Math.abs(rc.difference) <= 1 ? '#2f9e44' : '#e03131' }}>{inr(rc.difference)}</strong></div>
              <div><div style={{ color: '#888' }}>Lines checked</div><strong>{rc.rowsVerified}/{result.summary.transactionCount}</strong></div>
            </div>
            {!rc.statementBalanced && (
              <p style={{ fontSize: 12.5, color: '#664d03', marginTop: 10 }}>
                Our total does not match the bank's closing balance, so some lines were probably misread. They are highlighted below. Downloading the statement as CSV instead of PDF usually fixes this.
              </p>
            )}
          </div>

          {/* Summary — what matters for ITR */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'Money in', value: inr(result.summary.totalCredit), color: '#2f9e44' },
              { label: 'Money out', value: inr(result.summary.totalDebit), color: '#e03131' },
              { label: 'Interest you earned', value: inr(result.summary.interestIncome), color: '#8a5a00', note: 'Goes into your income tax return' },
              { label: 'Tax the bank cut (TDS)', value: inr(result.summary.tdsDebits), color: '#121212', note: 'You get credit for this' },
              { label: 'Lines read', value: String(result.summary.transactionCount), color: '#333' },
            ].map((s) => (
              <div key={s.label} style={{ background: '#ffffff', border: '1px solid #e4e6e3', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 12, color: '#888' }}>{s.label}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: s.color }}>{s.value}</div>
                {s.note && <div style={{ fontSize: 11, color: '#999' }}>{s.note}</div>}
              </div>
            ))}
          </div>

          {result.saved && (result.summary.interestIncome > 0 || result.summary.tdsDebits > 0) && (
            <div style={{ ...card, background: '#e7f5ff', fontSize: 13.5 }}>
              Saved. The interest and the tax the bank cut will fill in when you work out your income tax.{' '}
              <a href="/itr" style={{ color: '#8a5a00', fontWeight: 600 }}>Open income tax return</a>
            </div>
          )}

          {/* Transactions */}
          <div style={{ background: '#ffffff', border: '1px solid #e4e6e3', borderRadius: 14, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #ddd', textAlign: 'left' }}>
                  {['', 'Date', 'Details', 'Money out', 'Money in', 'Balance', 'Type', 'Books'].map((h) => (
                    <th key={h} style={{ padding: 10 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.transactions.map((t, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #eee', background: t.balanceVerified ? undefined : '#fff4e6' }}>
                    <td style={{ padding: 10 }} title={t.balanceVerified ? 'Verified against running balance' : 'This amount does not match the change in balance. Check this line.'}>
                      {t.balanceVerified ? 'OK' : 'Check'}
                    </td>
                    <td style={{ padding: 10, whiteSpace: 'nowrap' }}>{t.date}</td>
                    <td style={{ padding: 10 }}>{t.description}</td>
                    <td style={{ padding: 10, color: t.debit ? '#e03131' : undefined }}>{t.debit ? inr(t.debit) : '—'}</td>
                    <td style={{ padding: 10, color: t.credit ? '#2f9e44' : undefined }}>{t.credit ? inr(t.credit) : '—'}</td>
                    <td style={{ padding: 10 }}>{inr(t.balance)}</td>
                    <td style={{ padding: 10 }}><Badge style={{ background: '#fff6df', color: '#121212', borderRadius: 12 }}>{t.category}</Badge></td>
                    <td style={{ padding: 10 }} title={t.spend?.reason}>{t.spend?.kind === 'BUSINESS' ? 'Business' : t.spend?.kind === 'PERSONAL' ? 'Personal' : 'Check'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
