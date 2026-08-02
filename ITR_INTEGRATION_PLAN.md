# Go2-GST → ITR Integration — End-to-End Plan

**Goal:** Turn a full year of captured GST data into a legally-defensible, portal-ready Income Tax Return, using the *proven* logic from `shivprime94/file-itr` (workflow + decision rules), `Nootus/OpenTax` (deterministic tax engine), and the GST references already in the codebase.

**Thesis:** Go2-GST already holds every rupee of a small filer's business income and expenses (invoices, bank statements, TDS). That is exactly the raw material an ITR needs. We are **one bridge** away from "GST bookkeeping" → "one-click income-tax prep." file-itr is the playbook; OpenTax is the calculator; our transaction store is the fuel.

---

## 0. What already exists (audit before building)

| Asset | File | State |
|---|---|---|
| ITR engine (old/new regime, advance tax) | `src/lib/itr.ts` | **Exists but incomplete + has correctness bugs** (see §2) |
| ITR API route | `src/app/api/itr/route.ts` | Exists — manual input only |
| ITR page | `src/app/(app)/itr/page.tsx` | Exists — manual entry form |
| GST transaction store | `prisma/schema.prisma` (Transaction, LineItem) | Complete |
| Bank statement parser | `src/lib/bank-parser.ts`, BankTransaction | Complete — a TDS/income source |
| TDS/TCS logic | `src/lib/tds-tcs.ts` | Exists |
| Telegram bot | `src/app/api/telegram/route.ts` | Complete — reminder channel |
| AI chat | `src/app/api/chat/route.ts` | Complete — the ITR conversational surface |
| CA report | `src/lib/ca-portal.ts`, `ca-report` | Complete |
| Vendor P&L | `src/lib/vendor-pl.ts` | Complete — feeds business income |

**Conclusion:** Do NOT rebuild from scratch. Fix `itr.ts`, add a data bridge, add persistence, and layer file-itr's decision logic on top.

---

## 1. Target architecture (the GST→ITR bridge)

```
                 ┌────────────────────────────────────────────┐
                 │ EXISTING GST LAYER (done)                  │
                 │ Transaction · LineItem · BankTransaction   │
                 │ Vendor · TDS/TCS · GSTR-1/3B               │
                 └───────────────────┬────────────────────────┘
                                     │  aggregate over FY
                                     ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ STAGE A — INCOME RECONCILIATION  (lib/itr/reconcile.ts) [NEW]     │
   │ Tie every income head to a source doc (file-itr Phase 3)          │
   │  • Business receipts  = Σ INCOME transactions (Direction.INCOME)  │
   │  • Business expenses  = Σ EXPENSE transactions (deductible)       │
   │  • TDS credit         = Σ tdsAmount + bank-statement TDS debits   │
   │  • Interest income    = bank credits classified "interest"        │
   │  • Salary/26AS/AIS     = user-supplied (Form 16 upload → OCR)     │
   │ Output: ReconciledIncome{} + per-head source-doc list + gaps      │
   └───────────────────────────────┬──────────────────────────────────┘
                                    ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ STAGE B — PRESUMPTIVE / P&L  (lib/itr/presumptive.ts) [NEW]       │
   │ 44ADA (50% of receipts) / 44AD (8%/6%) eligibility + computation  │
   │ vs. actual P&L from vendor-pl.ts (regular books)                  │
   └───────────────────────────────┬──────────────────────────────────┘
                                    ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ STAGE C — TAX ENGINE  (lib/itr/engine.ts) [REWRITE of itr.ts]     │
   │ Deterministic. Config-driven slabs. From OpenTax + file-itr §Tax  │
   │  slabs · surcharge · marginal relief · special rates (CG/crypto)  │
   │  · 87A rebate · cess · 234B/234C interest · regime comparison     │
   └───────────────────────────────┬──────────────────────────────────┘
                                    ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ STAGE D — FORM SELECTION  (lib/itr/form-select.ts) [NEW]          │
   │ ITR-1/2/3/4 decision tree (file-itr §5)                           │
   └───────────────────────────────┬──────────────────────────────────┘
                                    ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ STAGE E — SCHEDULE MAP + EXPORT  (lib/itr/schedules.ts) [NEW]     │
   │ Map income heads → Schedule S/HP/BP/CG/OS/VDA/VI-A                │
   │ Emit ITR-JSON (portal offline-utility shape) + human worksheet    │
   └───────────────────────────────┬──────────────────────────────────┘
                                    ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │ STAGE F — HAND-OFF + REMINDERS  [wire to existing bot/chat]       │
   │ Advance-tax installments → Telegram reminders                     │
   │ AI chat answers "which regime / what do I owe / what's missing"   │
   │ Human-only acts flagged (pay, submit, e-verify) — file-itr §9     │
   └──────────────────────────────────────────────────────────────────┘
```

**Key principle from file-itr, adopted wholesale:** *reconcile every rupee to a source document, compute independently, verify the portal preview against our own number to the rupee before the user submits.*

---

## 2. Bugs in the current `itr.ts` (must fix — these are wrong today)

The existing engine is a good skeleton but it is **not tax-correct**. Real defects:

1. **Capital gains taxed at slab rate (CRITICAL).**
   `itr.ts:65` folds `capitalGains.shortTerm + longTerm` into `grossIncome` and runs it through normal slabs. That is wrong.
   - LTCG on listed equity (§112A): **12.5% over a ₹1.25L exemption** (post 23-Jul-2024).
   - STCG on listed equity (§111A): **20%** (post 23-Jul-2024).
   - Crypto/VDA (§115BBH): **flat 30%, no loss set-off, no deductions**.
   These are *special rates* applied on top of slab tax — never slabbed.

2. **No surcharge.** Above ₹50L there is 10/15/25/37% surcharge (new regime caps at 25%). Missing entirely → under-computes tax for exactly the higher-value users who matter.

3. **No marginal relief** at the rebate boundary (new regime ₹12L cliff) or surcharge thresholds. Without it, someone at ₹12,00,001 appears to owe a discontinuous jump.

4. **No 234B/234C interest** on advance-tax shortfall — file-itr §6 requires it; affects every self-employed filer who didn't pre-pay.

5. **80CCD(2) employer NPS** is allowed in the **new** regime too — current new-regime path allows only the ₹75k standard deduction.

6. **No presumptive (44AD/44ADA)** path — the single most relevant scheme for our freelancer/small-vendor base.

7. **Stateless.** Nothing is persisted; no `ITRComputation` model. Can't resume, can't remind, can't audit.

8. **Manual input only** — `ITRInput` is hand-typed. The whole point of Go2-GST is that we already *have* the numbers.

> ⚠️ **Rates must be config-driven, not hardcoded.** Tax law changes every Budget. Put every slab/threshold/rate in `src/lib/itr/rates/AY2026-27.ts` keyed by assessment year. Confidence on the FY2025-26 numbers below is *moderate-high* — they must be re-verified against the Finance Act before each filing season.

---

## 3. Data model additions (Prisma)

Append to `prisma/schema.prisma`:

```prisma
model ITRComputation {
  id                String   @id @default(cuid())
  userId            String
  user              User     @relation(fields: [userId], references: [id])
  assessmentYear    String   // "2026-27"
  financialYear     String   // "2025-26"
  residentialStatus String   @default("RESIDENT") // RESIDENT | RNOR | NR
  ageBracket        String   @default("BELOW_60")  // BELOW_60 | SENIOR | SUPER_SENIOR

  // Reconciled inputs (snapshot at compute time — auditable)
  reconciledInput   Json     // ReconciledIncome + deductions + prepaid taxes
  sourceDocs        Json     // per-head list of Transaction/BankTxn ids used

  // Results
  recommendedRegime String   // "old" | "new"
  oldRegimeResult   Json
  newRegimeResult   Json
  selectedForm      String   // ITR-1 | ITR-2 | ITR-3 | ITR-4
  presumptiveScheme String?  // 44AD | 44ADA | null

  // Export
  itrJson           Json?    // portal-shaped export
  worksheetHtml     String?  // human-readable computation sheet

  // Advance tax
  advanceTaxSchedule Json?

  status            String   @default("DRAFT") // DRAFT | REVIEWED | FILED
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  @@unique([userId, assessmentYear])
  @@index([userId])
}

model DeductionProof {
  id             String   @id @default(cuid())
  itrId          String
  section        String   // "80C" | "80D" | "24b" | "HRA" | ...
  amount         Decimal  @db.Decimal(12, 2)
  description    String?
  documentUrl    String?  // uploaded proof
  verified       Boolean  @default(false)
  createdAt      DateTime @default(now())

  @@index([itrId])
}
```

Add `itrComputations ITRComputation[]` to the `User` model.

---

## 4. Stage C — the tax engine rewrite (`src/lib/itr/engine.ts`)

Replace the body of `itr.ts` (keep the file for backward-compat re-exports). Structure:

**4.1 Rate config (`rates/AY2026-27.ts`)** — single source of truth:
```ts
export const AY_2026_27 = {
  newRegime: {
    standardDeduction: 75000,
    slabs: [ [0,400000,0],[400000,800000,5],[800000,1200000,10],
             [1200000,1600000,15],[1600000,2000000,20],
             [2000000,2400000,25],[2400000,Infinity,30] ],
    rebate87A: { incomeCeiling: 1200000, maxRebate: 60000 }, // + marginal relief
    surchargeCap: 25, // new regime caps surcharge at 25%
  },
  oldRegime: {
    standardDeduction: 50000,
    slabs: { // by age bracket
      BELOW_60:   [ [0,250000,0],[250000,500000,5],[500000,1000000,20],[1000000,Infinity,30] ],
      SENIOR:     [ [0,300000,0],[300000,500000,5],[500000,1000000,20],[1000000,Infinity,30] ],
      SUPER_SENIOR:[ [0,500000,0],[500000,1000000,20],[1000000,Infinity,30] ],
    },
    rebate87A: { incomeCeiling: 500000, maxRebate: 12500 },
  },
  surcharge: [ // slab-style on tax, by total income
    [5000000, 10000000, 10],[10000000, 20000000, 15],
    [20000000, 50000000, 25],[50000000, Infinity, 37], // 37% old regime only
  ],
  cess: 4,
  specialRates: {
    ltcgEquity112A: { rate: 12.5, exemption: 125000 },
    stcgEquity111A: { rate: 20 },
    vda115BBH:      { rate: 30 }, // no set-off, no deductions
  },
  deductionCaps: {
    "80C": 150000, "80CCD1B": 50000, "80D_self": 25000, "80D_seniorParents": 50000,
    "24b": 200000, "80TTA": 10000, "80TTB": 50000, "80E": Infinity, "80G": Infinity,
  },
  advanceTax: { threshold: 10000, installments: [ [ "06-15",15],["09-15",45],["12-15",75],["03-15",100] ] },
  interest: { "234B": 1, "234C": 1 }, // % per month
} as const;
```

**4.2 Engine functions:**
- `computeSlabTax(income, slabs)` — keep existing marginal logic.
- `computeSpecialRateTax(cg, vda, rates)` — LTCG/STCG/crypto **separate** from slab income.
- `computeSurcharge(taxOnTotal, totalIncome, regime)` — with marginal relief.
- `computeRebate87A(taxableExSpecial, tax, regime)` — with marginal relief at ceiling.
- `computeInterest234BC(shortfall, installments)` — advance-tax interest.
- `computeRegime(input, regime, rates)` → full `ITRResult` (extend interface with `surcharge`, `specialRateTax`, `interest234B`, `interest234C`, `marginalRelief`).
- `computeITR(input)` → runs both regimes, returns `recommended` **with a one-line reason** (file-itr decision tree §Regime).

**4.3 Regime lock rule (file-itr §4):** if the filer has business income and missed **Form 10-IEA** before the due date, they are locked into the new regime — surface this as a hard flag, not a silent default.

---

## 5. Stage A — income reconciliation bridge (`src/lib/itr/reconcile.ts`) — THE killer feature

This is what neither reference repo has and what makes Go2-GST unique. Pull from the data we already store:

```ts
export interface ReconciledIncome {
  businessReceipts: number;   // Σ Transaction where direction=INCOME, FY match
  businessExpenses: number;   // Σ deductible EXPENSE transactions
  netBusinessProfit: number;
  interestIncome: number;     // BankTransaction credits classified "interest"
  otherIncome: number;
  tdsCredit: number;          // Σ tdsAmount + bank TDS debits (26AS proxy)
  sourceDocs: Record<string, string[]>; // head → [transactionId...]
  gaps: string[];             // heads we couldn't source → ask user
}

export async function reconcileFromGST(userId: string, fy: string): Promise<ReconciledIncome>
```

Logic (file-itr Phase 3 discipline — one number per head, each tied to a document id):
1. Query `Transaction` for the FY, split by `transactionDirection`.
2. Business receipts = Σ `grandTotal` of INCOME (or net-of-GST taxable value — configurable).
3. Deductible expenses = Σ EXPENSE, excluding capital purchases and personal.
4. TDS credit = Σ `tdsAmount` + bank-statement debits tagged TDS → **26AS/AIS proxy**.
5. Interest income = `BankTransaction` credits categorized "interest".
6. **Gaps:** salary (Form 16), capital gains (broker statement), house property — flag for user upload; run through existing `doc-ocr.ts`/`doc-classify.ts` to auto-extract Form 16 / broker P&L.
7. Return the source-doc map so the worksheet can show *"₹X business income, traced to N invoices."*

> This is the file-itr reconciliation methodology, but automated against real stored data instead of asking the user to gather papers.

---

## 6. Stage B — presumptive vs. regular (`src/lib/itr/presumptive.ts`)

file-itr §5 + Income Head Mapping. For the freelancer/small-business core:

- **44ADA (professions):** taxable = **50% of gross receipts**, eligible if receipts ≤ ₹75L (with ≤5% cash) / ₹50L otherwise. No books needed.
- **44AD (business):** taxable = **8%** of receipts (**6%** for digital/bank receipts), eligible if turnover ≤ ₹3Cr (≤5% cash) / ₹2Cr otherwise.
- Compare presumptive taxable income vs. **actual net profit** from `vendor-pl.ts` — recommend the lower legitimate option, flag the ₹1L no-books threshold and the **"no-account balance-sheet" portal defect** (file-itr §7 hazard: presumptive filers must not leave the balance-sheet liabilities side blank).
- Output feeds Stage C as `businessIncome`.

---

## 7. Stage D — ITR form selection (`src/lib/itr/form-select.ts`)

Direct codification of file-itr §5 decision tree:

```
ITR-1 (Sahaj): resident · total income ≤ ₹50L · salary + 1 house property +
               other sources · NO capital gains · NO business
ITR-4 (Sugam): presumptive 44AD/44ADA · total income ≤ ₹50L · NO capital gains
ITR-2:         salary + capital gains + multiple properties · NO business
ITR-3:         business not qualifying for ITR-4, OR capital gains + business
```
Return `{ form, reasons[], blockers[] }` so the UI can explain *why*.

---

## 8. Stage E — schedule mapping + export (`src/lib/itr/schedules.ts`)

Map each reconciled head to its portal schedule (file-itr Income-Head table):

| Head | Schedule | Rule |
|---|---|---|
| Salary | S | §17(1), standard deduction once |
| House property | HP | 30% std ded, §24(b) interest (old only) |
| Business/presumptive | BP + P&L 61–62 | 44AD/44ADA |
| Capital gains | CG | 111A / 112A / holding periods |
| Interest, dividends | OS | slab; 80TTA/80TTB old only |
| Crypto/VDA | VDA | flat 30% §115BBH |
| Deductions | VI-A | old regime only (+80CCD(2) both) |

**Two outputs:**
1. **Human worksheet** (`worksheetHtml`) — reuse the CA-report/PDF machinery (`ca-portal.ts`, `invoice-pdf.ts`) to render a rupee-by-rupee computation the user/CA can check.
2. **Portal ITR-JSON** — the offline-utility import shape. Mirror what `gstr1.ts` does for GSTN JSON v1.7 (we already generate portal JSON for GST — same pattern, different schema). Cross-check the JSON's total-income and tax against the engine output *to the rupee* before emitting (file-itr §8 validation).

---

## 9. Stage F — hand-off, reminders, chat

**9.1 Advance-tax reminders (reuse Telegram bot):**
- `computeAdvanceTax` already exists — persist the schedule on `ITRComputation.advanceTaxSchedule`.
- Add a cron/scheduled job that, near each installment date (15 Jun/Sep/Dec/Mar), messages the linked `telegramChatId`: *"Advance tax installment 2 due 15 Sep: ₹X (cumulative 45%). Pay via e-Pay Tax, minor head 'Self-Assessment'."*
- Wire through the existing `src/app/api/telegram/route.ts` send path.

**9.2 AI chat integration (reuse `src/app/api/chat/route.ts`):**
- Add ITR context to the chat system prompt: current reconciled income, recommended regime, balance due, missing docs.
- Answer file-itr-style questions: *"which regime is cheaper for me and why," "what do I owe," "what documents am I missing," "am I eligible for 44ADA."*
- Adopt file-itr's **factual-options, not advice** boundary — explain trade-offs, never "buy this policy."

**9.3 Human-only acts (file-itr §9 — hard boundaries, enforce in UI):**
- The app **never** handles portal login, passwords, OTP, card data.
- The app **never** clicks Submit / Proceed to e-Verify / pays tax.
- Present exact payment amount + Self-Assessment minor-head code; the user pays and e-verifies within 30 days. Show a checklist ending in ITR-V retention.

---

## 10. Deduction checklist + proactive prompting (file-itr §Checklist)

Build a `DEDUCTION_CHECKLIST` constant (80C, 80CCD(1B), 80CCD(2), 80D, 24(b), HRA, 80E, 80G, 80TTA/TTB, 80EEB, 80DD/DDB/U, capital-loss carry-forward). Surface it:
- In the ITR page as a guided form (only when old regime is viable).
- In chat as proactive nudges: *"You claimed ₹90k of ₹1.5L 80C — do you have PPF/ELSS/LIC receipts to add?"*
- Each claim optionally backed by a `DeductionProof` upload → `verified` flag.

---

## 11. API + UI surface

**API routes (extend/add under `src/app/api/itr/`):**
- `POST /api/itr/reconcile` — run Stage A, return reconciled income + gaps.
- `POST /api/itr/compute` — run engine, persist `ITRComputation`, return both regimes + form + advance tax.
- `GET  /api/itr/[ay]` — fetch saved computation.
- `POST /api/itr/export` — emit worksheet HTML + portal JSON.
- `POST /api/itr/deductions` — add/verify `DeductionProof`.

**UI (`src/app/(app)/itr/page.tsx` upgrade):**
- Step 1: pick AY, residential status, age → auto-reconcile from GST data (show sourced numbers + gaps).
- Step 2: upload Form 16 / broker statement for gaps (existing OCR pipeline).
- Step 3: deduction checklist (old regime).
- Step 4: **regime comparison card** (side-by-side, recommended + reason).
- Step 5: form selection + worksheet download + portal-JSON download.
- Step 6: advance-tax schedule + "enable Telegram reminders" toggle.
- Persistent banner: *"Not professional tax advice — you remain responsible for filed figures"* (file-itr disclaimer).

---

## 12. Phased roadmap

| Phase | Scope | Deliverable | Depends on |
|---|---|---|---|
| **P0 — Correct the engine** | Fix §2 bugs: special-rate CG/crypto, surcharge, marginal relief, 234B/234C, config-driven rates, 80CCD(2) in new regime | `lib/itr/engine.ts` + `rates/AY2026-27.ts` + unit tests | none |
| **P1 — Persistence** | `ITRComputation` + `DeductionProof` models, migration, save/fetch | Prisma + `/api/itr/compute`, `/api/itr/[ay]` | P0 |
| **P2 — Reconciliation bridge** | Stage A from GST/bank data with source-doc traceability | `lib/itr/reconcile.ts` + `/api/itr/reconcile` | P1 |
| **P3 — Presumptive + form select** | 44AD/44ADA, ITR-1/2/3/4 decision tree | `lib/itr/presumptive.ts`, `form-select.ts` | P2 |
| **P4 — Schedule map + export** | Worksheet HTML + portal ITR-JSON with rupee cross-check | `lib/itr/schedules.ts` + `/api/itr/export` | P3 |
| **P5 — Hand-off UX** | Upgraded ITR page, deduction checklist, disclaimers, human-only-act gating | `itr/page.tsx` | P4 |
| **P6 — Reminders + chat** | Advance-tax Telegram reminders, ITR context in AI chat | telegram + chat routes | P5 |
| **P7 — Form 16 / AIS ingest** | OCR Form 16, 26AS/AIS reconciliation to close gaps automatically | extend `doc-ocr.ts`/`doc-classify.ts` | P2 |

**Ship order rationale:** the engine is wrong *today*, so P0 is non-negotiable and independent. Everything else stacks on a correct calculator.

---

## 13. Correctness & compliance safeguards (non-negotiable)

1. **Config-driven rates, versioned by AY** — never hardcode in logic. Re-verify against the Finance Act each season.
2. **Deterministic engine, never LLM arithmetic** — file-itr assumes the model does math; that is unacceptable in production. The LLM explains; TypeScript computes.
3. **Rupee-level cross-check** — engine output vs. exported JSON vs. portal preview must reconcile exactly before any user submission (file-itr §8).
4. **Source-doc traceability** — every income head links to the transaction/bank-txn ids that produced it; every deduction to a proof.
5. **AIS-gap honesty** — declare unreported-but-taxable income; omission invites §270A penalty (file-itr Phase 3).
6. **Hard human-only boundary** — no login/OTP/payment/submit automation, ever.
7. **Standing disclaimer** — not professional advice; user owns the figures.

---

## 14. Testing

- **Golden-case unit tests** for the engine: known salary/CG/crypto/presumptive scenarios with hand-verified expected tax (build from OpenTax test vectors + published CBDT examples). Cover surcharge boundaries and the ₹12L rebate cliff (marginal relief).
- **Reconciliation tests**: seeded Transaction/BankTransaction fixtures → expected `ReconciledIncome`.
- **Regime-selection tests**: high-deduction filer → old wins; low-deduction → new wins; business-past-10IEA → locked new.
- **Export round-trip**: engine total == worksheet total == portal-JSON total, to the rupee.

---

## 15. What we take from each source

| Source | What we lift | What we ignore |
|---|---|---|
| `file-itr` | Workflow, regime decision tree, form-selection rules, deduction checklist, schedule mapping, portal hazards, human-only boundaries, reconciliation discipline | Its assumption that the LLM does the math; its skill/prompt packaging (we implement in code) |
| `Nootus/OpenTax` | Deterministic slab/surcharge/advance-tax engine + test vectors, Schedule FA/DTAA (future) | — |
| Existing Go2-GST | Transaction store, bank parser, TDS logic, OCR pipeline, Telegram bot, AI chat, PDF/report rendering | — |

---

**Bottom line:** file-itr is proven, but it is a *prompt*, not a product. The value is its distilled domain logic. Go2-GST already owns the data and the delivery channels (chat, Telegram, OCR, PDF). The work is: (1) make the tax math *correct and deterministic*, (2) *auto-feed it from the GST data we already have*, (3) wrap it in file-itr's proven decision rules and human-in-the-loop boundaries. That combination — GST-data-driven ITR prep — is something neither reference repo has, and it is a genuine differentiator.
