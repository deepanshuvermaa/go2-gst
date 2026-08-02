'use client'

import { useState, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`

interface Txn {
  date: string; description: string; debit: number | null; credit: number | null
  balance: number; category: string; categoryConfidence: number; balanceVerified: boolean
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

const card = { background: '#eef2fb', borderRadius: 14, padding: 20, marginBottom: 20 } as const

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
    <div style={{ background: '#fcfcfc', minHeight: '100vh', padding: 32, maxWidth: 860 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Bank Statement</h1>
      <p style={{ color: '#666', marginBottom: 20, fontSize: 14 }}>
        Upload the same statement your CA asks for at ITR time. We read it, verify every line against the running balance, and pull out your interest income & TDS for your return.
      </p>

      {/* What you need to provide */}
      <div style={{ ...card, background: '#e7f5ff' }}>
        <strong style={{ fontSize: 15 }}>📋 What you need to provide</strong>
        <ol style={{ margin: '10px 0 0', paddingLeft: 20, fontSize: 13.5, color: '#333', lineHeight: 1.7 }}>
          <li>Your bank's <strong>statement for the financial year</strong> (1 April – 31 March) — the account where your business income lands.</li>
          <li>Use the <strong>digital e-statement PDF</strong> downloaded from net-banking (or a <strong>CSV export</strong>). <span style={{ color: '#c92a2a' }}>Not a photo or scan</span> — those have no text to read.</li>
          <li>If the PDF is <strong>password-protected</strong>, keep the password handy (often your PAN + date of birth, or as your bank specifies).</li>
          <li>Tick <strong>“Save to my account”</strong> so the interest & TDS flow straight into your ITR.</li>
        </ol>
        <p style={{ fontSize: 12.5, color: '#555', marginTop: 10 }}>
          ✅ Supported: text-based PDF, CSV &nbsp;·&nbsp; We show you a <strong>balance-reconciliation check</strong> so you can trust the numbers before filing.
        </p>
      </div>

      {/* Upload */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        style={{ background: dragging ? '#eef2fb' : '#fff', border: `2px dashed ${dragging ? '#3b5bdb' : '#ccc'}`, borderRadius: 14, padding: 40, textAlign: 'center', cursor: 'pointer', marginBottom: 16 }}
      >
        <input ref={inputRef} type="file" accept=".pdf,.csv" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null) }} />
        <p style={{ color: '#555', margin: 0 }}>{file ? `📄 ${file.name}` : 'Drag & drop your statement here, or click to browse (PDF / CSV)'}</p>
      </div>

      {askPassword && (
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, color: '#333', display: 'block', marginBottom: 4 }}>PDF Password</label>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter statement password" style={{ height: 42, borderRadius: 10, maxWidth: 320 }} />
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Save to my account (use in ITR)
        </label>
        <Button onClick={upload} disabled={!file || loading} style={{ background: '#3b5bdb', color: '#fff', borderRadius: 10, height: 42, padding: '0 24px' }}>
          {loading ? 'Reading & verifying…' : 'Upload & Parse'}
        </Button>
      </div>

      {notice && (
        <div style={{ ...card, background: '#fff3cd', color: '#664d03', fontSize: 13.5 }}>⚠️ {notice}</div>
      )}

      {result && result.ok && result.saveWarning && (
        <div style={{ ...card, background: '#fff3cd', color: '#664d03', fontSize: 13 }}>⚠️ {result.saveWarning}</div>
      )}

      {result && result.ok && rc && (
        <>
          {/* Reconciliation verdict */}
          <div style={{ ...card, background: rc.statementBalanced ? '#ebfbee' : '#fff4e6', border: `1.5px solid ${rc.statementBalanced ? '#40c057' : '#ff922b'}` }}>
            <strong style={{ fontSize: 15 }}>
              {rc.statementBalanced ? '✅ Statement reconciled — the numbers add up' : '⚠️ Reconciliation mismatch — review before using'}
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginTop: 12, fontSize: 13 }}>
              <div><div style={{ color: '#888' }}>Opening</div><strong>{inr(rc.openingBalance)}</strong></div>
              <div><div style={{ color: '#888' }}>Closing (stated)</div><strong>{inr(rc.closingBalance)}</strong></div>
              <div><div style={{ color: '#888' }}>Closing (computed)</div><strong>{inr(rc.computedClosing)}</strong></div>
              <div><div style={{ color: '#888' }}>Difference</div><strong style={{ color: Math.abs(rc.difference) <= 1 ? '#2f9e44' : '#e03131' }}>{inr(rc.difference)}</strong></div>
              <div><div style={{ color: '#888' }}>Rows verified</div><strong>{rc.rowsVerified}/{result.summary.transactionCount}</strong></div>
            </div>
            {!rc.statementBalanced && (
              <p style={{ fontSize: 12.5, color: '#664d03', marginTop: 10 }}>
                The computed closing balance doesn’t match the statement. Some rows may have mis-parsed — the flagged rows are marked below. A CSV export usually fixes this.
              </p>
            )}
          </div>

          {/* Summary — what matters for ITR */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'Total Credits', value: inr(result.summary.totalCredit), color: '#2f9e44' },
              { label: 'Total Debits', value: inr(result.summary.totalDebit), color: '#e03131' },
              { label: 'Interest Income', value: inr(result.summary.interestIncome), color: '#3b5bdb', note: '→ ITR Schedule OS' },
              { label: 'TDS Detected', value: inr(result.summary.tdsDebits), color: '#7048e8', note: '→ 26AS check' },
              { label: 'Transactions', value: String(result.summary.transactionCount), color: '#333' },
            ].map((s) => (
              <div key={s.label} style={{ background: '#eef2fb', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 12, color: '#888' }}>{s.label}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: s.color }}>{s.value}</div>
                {s.note && <div style={{ fontSize: 11, color: '#999' }}>{s.note}</div>}
              </div>
            ))}
          </div>

          {result.saved && (result.summary.interestIncome > 0 || result.summary.tdsDebits > 0) && (
            <div style={{ ...card, background: '#e7f5ff', fontSize: 13.5 }}>
              💡 Saved. Your <strong>interest income</strong> and <strong>TDS</strong> will auto-fill when you compute your return.{' '}
              <a href="/itr" style={{ color: '#3b5bdb', fontWeight: 600 }}>Go to ITR →</a>
            </div>
          )}

          {/* Transactions */}
          <div style={{ background: '#eef2fb', borderRadius: 14, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #ddd', textAlign: 'left' }}>
                  {['', 'Date', 'Description', 'Debit', 'Credit', 'Balance', 'Category'].map((h) => (
                    <th key={h} style={{ padding: 10 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.transactions.map((t, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #eee', background: t.balanceVerified ? undefined : '#fff4e6' }}>
                    <td style={{ padding: 10 }} title={t.balanceVerified ? 'Verified against running balance' : 'Amount did not match balance movement — check this row'}>
                      {t.balanceVerified ? '✅' : '⚠️'}
                    </td>
                    <td style={{ padding: 10, whiteSpace: 'nowrap' }}>{t.date}</td>
                    <td style={{ padding: 10 }}>{t.description}</td>
                    <td style={{ padding: 10, color: t.debit ? '#e03131' : undefined }}>{t.debit ? inr(t.debit) : '—'}</td>
                    <td style={{ padding: 10, color: t.credit ? '#2f9e44' : undefined }}>{t.credit ? inr(t.credit) : '—'}</td>
                    <td style={{ padding: 10 }}>{inr(t.balance)}</td>
                    <td style={{ padding: 10 }}><Badge style={{ background: '#3b5bdb', color: '#fff', borderRadius: 12 }}>{t.category}</Badge></td>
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
