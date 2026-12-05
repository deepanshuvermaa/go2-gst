# Go2GST — The Ultimate Plan (Handoff)

> Last updated: 2026-12-02. Source of truth for turning Go2GST from a feature-rich prototype into the
> default GST + ITR tool for Indian micro/small businesses and their CAs.
> Track local engineering as it lands. Engineering can proceed across phases on localhost.
> The **exit gates** apply to customer rollout and commercial validation.

For the current implementation, see [local engineering progress across phases](#local-engineering-progress-across-phases) and the Phase 0 and Phase 1 updates below. The audit snapshot records the original prototype and its findings.

---

## Production status (2026-12-06)

Verified locally on a throwaway Postgres 16 + Firebase Auth emulator: typecheck, 12 migrations on a fresh DB, legacy upgrade, corpus, 20 unit tests, production build, full tenant-isolation suite — all green.

**Launch blockers that are not code (owner action):**
- [ ] Commit + push this work; Railway's last deploy (`9f6cec9`, June) failed to build and the service is offline.
- [ ] Railway env: `GROQ_API_KEY`, `AI_PROCESSING_ENABLED`, `FIREBASE_STORAGE_BUCKET` (private, uniform access), `CRON_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `GO2GST_LEGAL`, `GO2GST_GST_ISSUER`, Razorpay keys + plan id, `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`. Remove `GROQ_API_KEYS`.
- [ ] Schedule `npm run jobs:account-deletions` daily (Railway cron service).
- [ ] Railway Postgres backups enabled + one restore drill; confirm region (screenshot shows Southeast Asia, not India).
- [ ] CA review of golden tax cases; lawyer review of legal pages.
- [ ] Upgrade `firebase` (client) and `prisma` majors to clear 7 high-severity transitive advisories (none in code paths we call, but must be cleared).

## 0. Prototype audit snapshot (2026-12-02)

**Stack:** Next.js 16 (App Router, standalone), React 19, Prisma 7 + PostgreSQL, Firebase phone-OTP auth,
Firebase Storage, Groq (Llama 3.3 70B / Llama 4 Scout), Tesseract.js OCR, unpdf. Railway deploy.
~13.3k lines of TS across 19 app pages and 37 API routes. Builds clean.

**Built (breadth is real):** bill scan + 4-stage AI extraction (classify → extract → validate → decide ITC),
correction-rule engine, eval framework, vendors + vendor P&L, bank-statement parsing, GSTR-1 / GSTR-3B JSON,
HSN lookup, TDS/TCS, invoice generator, Tally/CSV/GSTR bulk import + Tally export, P&L / balance sheet,
CA portal + CA report, AI tax chat, Telegram bot, reconciliation, segregation, audit, ITR engine
(AY 2026-27, old vs new regime, 44AD/44ADA, advance tax, deductions, GST→ITR bridge).

**Not built (each one blocks revenue):**
- No payments / plans / quotas / metering.
- No GSTN connectivity: no GSTR-2B fetch, no direct filing, no e-invoice (IRP), no e-way bill.
- No WhatsApp channel (Telegram only — low SMB penetration in India).
- Tests: one corpus script; no route/tenant/calc test suite.
- No error monitoring, rate limiting, backups policy, legal pages, DPDP consent flow.

**Critical defects found (must fix before ANY real user data):**
| # | Issue | Where | Severity |
|---|---|---|---|
| C1 | `userId` / `caUserId` taken from request body/query → any logged-in user can read/act on anyone's data (IDOR) | `api/ca`, `api/gstr1`, `api/gstr3b`, `api/reports/pl`, `api/tally`, `api/documents/process` (`"demo"` fallback) | Critical |
| C2 | Middleware only checks that a `session` cookie *exists*, not that it's valid; routes without `getCurrentUser` are effectively public to any cookie value | `src/middleware.ts` + routes above | Critical |
| C3 | Uploaded invoices are stored `public: true` + `makePublic()` → guessable public URLs for financial documents | `src/lib/storage.ts` | Critical (DPDP exposure) |
| C4 | `documents/search`, `gstin/[gstin]`, `hsn`, `invoices/generate`, `ca` have no `getCurrentUser` | API routes | High |
| C5 | GSTIN "lookup" calls a `sheet.best` spreadsheet endpoint — not an authoritative source | `src/lib/gstin-lookup.ts` | High (trust) |
| C6 | Rotating multiple free Groq keys to dodge rate limits — ToS + reliability risk; financial docs sent to a US LLM without disclosure | `.env.example`, extraction | High |
| C7 | Tenancy is mostly `userId`-scoped; `organizationId` only used in rules → CA multi-client model is not enforced at data layer | schema + routes | High |
| C8 | `cron` reminder secret is optional (`if (secret)`) → open endpoint if env unset | `api/itr/reminders` | Medium |

**Readiness score (my estimate, moderate confidence):**
- Demo / pitch readiness: **75%**
- Closed beta with friendly users: **45%** (after Phase 0 → 70%)
- Paid public launch: **30%**
- "Category king": **<10%** — the gap is distribution + filing rails + trust, not features.

---

## 1. The strategic call (read before building anything)

**Strongest counterargument to "add more features and go viral":** the market is crowded, cheap and
trust-gated. Vyapar / myBillBook own sales-side billing for ₹100–400/month; Tally owns the CA's desktop;
Clear and Zoho own GST filing + accounting; Suvit already automates bill → Tally for CAs. A 25-feature app
with shallow depth loses to every one of them on its own home turf.

**Where we win — the wedge:** *the purchase side + money that's leaking.*
Billing apps record what you **sell**. Nobody makes it effortless to capture what you **buy**, prove your
input tax credit (ITC), chase vendors who didn't file, and hand clean books to the CA. Lost ITC is real
cash a business can see and feel. Positioning:

> **"Forward your bills on WhatsApp. We find the GST money you're losing, chase your vendors,
> and give your CA filing-ready books — GST and ITR in one place."**

**Three unfair advantages to build:**
1. **WhatsApp-native capture + vendor chase** (every chase message reaches a new business → built-in virality).
2. **CA multiplier** (one CA = 30–300 clients; free for clients, paid by CA, or the reverse).
3. **GST → ITR bridge** (already partly built; nobody small does both from the same data).

**What we deliberately don't build:** full double-entry ERP, inventory/POS, payroll, our own GSP licence.
Partner or integrate instead.

---

## 2. Competitive map

| Player | Core | Price (approx., verify) | Strength | Gap we exploit |
|---|---|---|---|---|
| Vyapar | Billing/inventory, mobile+desktop | Free tier; ~₹1.2k–4.8k/yr | Offline, kirana-friendly, huge base | Weak purchase capture, no ITC chase, no ITR |
| myBillBook (Razorpay-backed) | Billing for retailers/distributors | Free; ~₹2k–4k/yr | Payments, distribution | Same as Vyapar; sales-first |
| Khatabook | Ledger / credit book | Mostly free | Massive reach | Not compliance-grade |
| Zoho Books | Full accounting + GST filing | Free <₹25–50L turnover; ~₹749–1,499/mo | Depth, ecosystem | Accountant-grade UX, intimidating for micro SMB |
| Clear (ClearTax / ClearOne) | GST filing, recon, e-invoice, ITR | ~₹2.5k+/yr GST; enterprise quotes | Brand, GSP, recon power | Drifted up-market; micro SMB is an afterthought |
| TallyPrime | Desktop accounting, CA default | Licence ~₹22k+ (verify) | CA lock-in, trust | Desktop, manual entry, no AI capture |
| Busy / Marg | Desktop ERP for traders/pharma | Licence | Vertical depth | Same as Tally |
| Suvit | AI automation bill/bank → Tally for CAs | CA subscription | Direct competitor on CA side | Tally-only, CA-only; no SMB self-serve, no ITR |
| IRIS / Masters India / Cygnet etc. | GSP/ASP rails, e-invoice | B2B/API pricing | Licensed rails | Not a product for micro SMB → **partner, not compete** |
| Quicko / Tax2win / ClearTax ITR | ITR self-file | Free–₹2k+/filing | ITR UX | No GST data → manual business income |
| Govt portal + free offline tools | Free filing | Free | Authority | Painful UX, zero help |

Pricing figures are from 2026 aggregator pages that disagree with each other; treat as ranges and
re-verify on vendor pages before publishing pricing.

**Market-wide gaps (our backlog source):**
- [ ] Purchase-bill capture without data entry (photo / PDF / email / WhatsApp forward).
- [ ] GSTR-2B vs purchase-register reconciliation explained in rupees, not tables.
- [ ] Automated, polite vendor follow-up for non-filers (Sec 16(2)(aa) ITC risk).
- [ ] One dataset → GST returns **and** ITR (44AD/44ADA/ITR-3).
- [ ] Hindi + regional languages, voice queries.
- [ ] CA ↔ client document chase without WhatsApp chaos.
- [ ] Plain-language "what do I owe, by when, what happens if I miss it".

---

## 3. Revenue model (hypotheses — validate in Phase 1/2)

| Plan | Who | Price hypothesis | Includes |
|---|---|---|---|
| Free | Micro SMB | ₹0 | 25 bills/mo, ITC leak report, deadlines, GSTIN verify |
| Pro | SMB self-filer | ₹299/mo or ₹2,499/yr | Unlimited capture, 2B recon, vendor chase, GSTR JSON, Tally export |
| Pro + Filing | SMB | +₹99–199/return (after GSP partner) | Direct GSTR-1/3B filing |
| ITR | Proprietor / professional | ₹499–1,499 per filing | GST→ITR auto-fill, regime compare, e-file (after ERI) |
| CA Seat | CAs / tax practitioners | ₹1,999–4,999/mo by client band | Multi-client console, bulk recon, white-label client app |
| Usage add-ons | All | Metered | Extra OCR pages, e-invoice/e-way bill calls |

Unit-economics guardrail: AI + OCR + storage cost per active SMB must stay **< ₹40/month**. Measure in Phase 1.

---

## PHASE 0 — Stop the bleeding (Week 1–2) — *trust & security*

- [x] **C1/C4** Business routes derive identity from the verified session. Service routes authenticate their own callers, and document processing derives ownership from the session.
- [x] **C2** Middleware gates requests and protected routes use `requireUser()`. Tests check absent, forged and expired sessions.
- [x] **C3** Private bucket enforced at startup, 60-second signed URLs. Legacy objects: run `scripts/migrate-legacy-documents.ts --apply` against production once (ops step, not yet run).
- [x] **C7** Organization ownership and CA delegation are independent. A verified client must accept a current invitation before the CA can read purchases and can revoke access from the same screen.
- [x] **C8** Reminder cron requires a valid bearer secret and fails closed when `CRON_SECRET` is unset.
- [x] **C5** Standard GSTIN lookups use local format and checksum validation and return "unverified". Authoritative lookups depend on a GSP or verification provider.
- [x] **C6** Single `GROQ_API_KEY` behind `ai-provider.ts` with an on/off switch; rotation removed; processing outside India disclosed in /legal/privacy. Railway still has the old `GROQ_API_KEYS` variable — set `GROQ_API_KEY` + `AI_PROCESSING_ENABLED=true`.
- [x] Document intake enforces request and content limits, image format and dimensions, PDF page caps, and timeouts on reads and document processing.
- [x] PostgreSQL rate limits cover auth, extract, document processing, chat and Telegram. Telegram requires its secret-token header and responds to private chats.
- [x] Production-server integration tests cover every API handler's auth contract plus two-tenant workflow tests. The GitHub Actions workflow runs the suite against a freshly migrated PostgreSQL service.
- [x] Root logs and backups are archived locally and ignored. Git history has no tracked `.env` in the checked refs.
- [~] PII-free structured error logs + optional OTLP export exist. Alerting needs an OTLP endpoint configured (`OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`).

**Exit gate:** zero known IDOR; isolation tests green in CI; no public document URLs.

The application generates one-minute signed download links and denies legacy public references. Live bucket cutover and verification remain open. Scan Bill falls back to a private text preview when Groq is disabled or unavailable. The fallback does not post a financial transaction. The scan UI discloses the data sent to Groq and its US retention location. The operator still needs to configure the paid account and approve the formal privacy notice. Structured server errors can be forwarded to an OpenTelemetry collector and require a monitored destination in staging. See [Phase 0 operations](../docs/system-architecture.md#phase-0-operations).

The configured application origin returned HTTP 404 on health and readiness, the configured database reset the connection, and both default Firebase bucket names returned HTTP 404. A designated staging deployment and storage configuration are needed to finish the release checks.

The CI workflow also checks upgrades from a populated legacy database and exercises phone sign-in with the Firebase Auth emulator. The migration preserves legacy financial records, clears earlier Telegram links, and enables one-time binding of legacy accounts to Firebase user IDs.

---

## PHASE 1 — Paid-launch readiness (Week 3–6) — *make it a business*

**Money**
- [x] Razorpay subscription checkout, signature-verified webhooks, 14-day trial (code + tests). Live merchant keys not configured yet.
- [x] `Plan` / `Subscription` / `UsageCounter` models; account-scoped monthly quotas for successful captures and outbound AI requests.
- [x] GST invoices for our own subscription (`billing-invoices.ts`; needs `GO2GST_GST_ISSUER`).

Local billing includes hosted monthly checkout, signed event handling, retry-safe webhook receipts, a one-time card-free trial, and immutable subscription invoices. The localhost suite verifies these paths with synthetic Razorpay events. Customer cancellation and notification workflows, merchant tax review, and payment-provider acceptance remain open.

Account settings provide a private structured export and a deletion request with recent sign-in confirmation. The deletion worker revokes account access and purges data after a 24-hour delay while preserving detached subscription invoices for accounting. External job scheduling and the full privacy, terms, and refund notices remain open.

**Trust & legal**
- [x] /legal/privacy, /legal/terms, /legal/refunds; versioned consent recorded at sign-in (`termsVersion`, `termsAcceptedAt`); export + delete account. Needs `GO2GST_LEGAL` (entity + grievance officer) and a lawyer's review before launch.
- [ ] Daily DB backups with tested restore; India-region hosting for DB + files.
- [x] GST and ITR screens identify their outputs as drafts for review before filing.

**Correctness (this is a tax product — wrong numbers kill us)**
- [~] 16 hand-computed golden cases (both regimes, rebate relief, surcharge relief, caps, senior, capital gains, VDA, 44AD/ADA, advance tax, GSTR-3B notes/RCM/set-off). Found and fixed 3 engine bugs. CA sign-off still pending.
- [ ] Extraction eval: grow `fixtures/` to ≥300 real (anonymised) bills across formats/languages; publish field-level accuracy; block release on regression.
- [ ] Every AI-extracted number shows confidence + one-tap correction; corrections feed `CorrectionRule` / `GroundTruth`.

**Product focus**
- [ ] Cut the nav to the wedge: Capture → ITC/Leaks → Returns → CA. Hide segregation/audit/etc. behind "More" until usage proves them.
- [x] Signup: consent → OTP → name/email (validated) → business name + GSTIN (checksum-validated server-side, state derived) → dashboard.
- [x] New landing page: floating dark nav, inline-image headline, bill→extraction proof, feature cards, before/after comparison, pricing that matches entitlements, ASCII hands footer.
- [ ] Product analytics (PostHog or similar): activation = first 5 bills captured; retention = monthly active capture.

**Exit gate:** 30 paying users (any plan) + 5 CAs in beta; extraction accuracy ≥95% on key fields (GSTIN, invoice no., date, taxable value, tax); AI cost/user measured.

---

## PHASE 2 — The wedge: WhatsApp + ITC protection (Week 6–12)

- [ ] **WhatsApp Business Cloud API** (Meta, via direct or BSP): forward photo/PDF → extracted → reply with summary + "ITC ₹X claimable". Reuse the Telegram handler logic.
- [ ] Email-in address per org (`bills+<org>@…`) — IMAP/mailparser deps already installed.
- [ ] **GSTR-2B reconciliation v1:** user uploads 2B JSON/Excel from the portal (no GSP needed yet) → match against captured purchases → buckets: matched / missing in 2B / missing in books / value mismatch.
- [ ] **ITC Leak Report:** single rupee number + list of vendors causing it. This is the screenshot people share.
- [ ] **Vendor chase:** one tap sends a polite WhatsApp/SMS/email to non-filing vendor with invoice details; tracks responses; re-checks next 2B. Footer invites vendor to Go2GST (viral loop #1).
- [ ] Vendor compliance score (filing regularity) shown before you pay a vendor.
- [ ] Deadline engine: GSTR-1 / 3B / QRMP / CMP-08 / advance tax → WhatsApp reminders with amount due.
- [ ] Hindi UI + Hindi WhatsApp replies; then Marathi, Gujarati, Tamil, Telugu by demand.

**Exit gate:** ≥40% of captured bills arrive via WhatsApp/email; median user finds ≥₹1 of recoverable ITC in month 1; 300 paying users; vendor-chase invites → ≥5% sign-up.

---

## PHASE 3 — CA multiplier (Month 3–5)

- [ ] CA console: all clients, status per return per month, missing documents, risk flags — one screen.
- [x] Client invitation link can be shared on WhatsApp. The client signs in with the invited phone number and accepts access.
- [ ] CA seat billing and resale terms.
- [x] Run 2B reconciliation for up to ten consenting clients together.
- [ ] Bulk supplier delivery across client accounts with explicit send authorization. Business owners can prepare the top ten drafts in their own account.
- [ ] Tally push: voucher XML / TallyPrime import with ledger mapping memory per client (beat Suvit on SMB-side capture + ITR).
- [ ] White-label client portal (CA's logo) — CA's brand, our network.
- [x] Client submits GSTR-1 and GSTR-3B drafts. The CA approves the frozen copy or requests changes. The history records both timestamps and review decisions.
- [ ] CA referral economics: revenue share or free seats per paying client.

**Exit gate:** 100 paying CAs; ≥3,000 SMBs onboarded via CAs; CA monthly churn < 3%.

---

## PHASE 4 — Filing rails (Month 4–8, parallel with 3)

- [ ] Partner with a licensed GSP/ASP (shortlist 3, compare API coverage, price per call, SLA). Do **not** apply to become a GSP now.
- [ ] Register on the taxpayer "Manage API Access" GSP-ASP flow and build the user consent UX for it (verify current GSTN requirement and dates on the official portal).
- [ ] Authoritative GSTIN search + return-filing status via GSP.
- [ ] Auto-fetch GSTR-2A/2B; direct GSTR-1 and GSTR-3B file with EVC/DSC; save-then-file with user review.
- [ ] E-invoice (IRP) + e-way bill generation for users above thresholds.
- [ ] ITR: apply for **ERI** (e-Return Intermediary) registration with the Income Tax Dept; pre-fill from AIS/26AS; e-file + e-verify.
- [ ] Per-filing fees live; filing success rate dashboard.

**Exit gate:** ≥99% filing success; zero incorrect filings attributable to engine; 1,000 returns filed via us.

---

## PHASE 5 — Viral engine (continuous from Phase 2, scale in Month 6+)

- [ ] **Free tools as SEO/lead magnets (no login):** GSTIN verifier, HSN/SAC finder, ITC eligibility checker, GST late-fee calculator, old vs new regime calculator, 44AD estimator. Each ends with "find your actual leaks — upload 5 bills free".
- [ ] Programmatic SEO pages per HSN code / per state / per due date (Hindi + English).
- [ ] Invoices we generate carry UPI pay link + "Made with Go2GST" (removable on Pro) — viral loop #2.
- [ ] Vendor chase messages — viral loop #1 (Phase 2).
- [ ] CA-invites-clients — viral loop #3 (Phase 3).
- [ ] Referral: 1 month Pro per referred paying user, both sides.
- [ ] Shareable monthly "₹ saved" card for WhatsApp status.
- [ ] Content: deadline-week WhatsApp/YouTube Shorts in Hindi ("3B due Friday: 3 mistakes that cost ITC").
- [ ] Partnerships: trader associations, CA study circles/ICAI branch events, banks/NBFCs serving MSMEs.

**Exit gate:** blended CAC < 3 months of ARPU; ≥30% of signups from referral/vendor/CA loops.

---

## PHASE 6 — Moat (Month 9+)

- [ ] **Network data:** anonymised vendor filing-behaviour graph across all users → vendor risk score nobody else has at SMB scale.
- [ ] **Embedded finance:** GST-data-backed working-capital / invoice discounting via NBFC partners (Account Aggregator consent); ITC-backed cash-flow forecasting. Likely biggest revenue line long-term.
- [ ] **AI accountant agent:** answers "can I claim this?", drafts replies to GST notices (DRC-01 etc.) for CA review, explains every number with source bills.
- [ ] Notice management: upload notice → classify → deadline → draft response → CA review.
- [ ] Open API for billing apps to send purchase data in (turn Vyapar/myBillBook users into our users instead of fighting them).

---

### Local engineering progress across phases

- Phase 2 accepts GSTR-2B JSON for the GSTIN in the signed-in account’s business profile. The report compares captured purchases with supplier invoices and notes, saves the statement by month, and shows differences, vendors, and estimated ITC exposure. Amendments and ambiguous matches require review. Nonempty unsupported sections suppress the combined exposure figure. Portal Excel imports remain open.
- Phase 2 also lets users prepare supplier follow-ups, copy the draft, and record when they sent it. Later statements can resolve a follow-up once all of its documents match. Provider delivery and reply tracking remain open.
- Phase 3 gives accountants a month-by-month client list with purchase counts and statement status. Accountants can reconcile selected clients together or open an individual purchase summary. Clients can submit frozen drafts for review, download the approved copy, and see prior decisions. Revoking consent removes access and withdraws pending reviews. Live filing remains open.
- Phase 5 has a public GSTIN format and checksum check and an HSN/SAC catalog search at `/tools`. Live registration status and the other calculators remain open.
- The npm registry advisory scan of the public production lockfile entries found no remaining critical matches after dependency updates. High-severity transitive advisories still need remediation and review before deployment.

The commercial exit gates still apply independently of localhost verification. Production filing depends on approved provider access, production tenant and storage checks, and tax review. The remaining feature checklists above track engineering still to build.

## 4. North-star metrics

| Metric | Phase 1 | Phase 2 | Phase 3 | 12 months |
|---|---|---|---|---|
| Paying SMBs | 30 | 300 | 3,000 (incl. via CA) | 25,000 |
| Paying CAs | 5 (beta) | 20 | 100 | 1,000 |
| ITC recovered for users (cumulative ₹) | tracked | ₹50L | ₹5 Cr | ₹50 Cr |
| Extraction key-field accuracy | ≥95% | ≥97% | ≥98% | ≥98.5% |
| MRR | — | ₹1L | ₹10L | ₹1 Cr |

These targets are aggressive planning numbers, not forecasts. Re-baseline after Phase 1 with real conversion data.

---

## 5. Kill / defer list (protect focus)

- Defer: own POS/inventory, payroll, full double-entry ERP, own GSP licence, desktop app.
- Kill if unused after Phase 1 analytics: segregation, standalone audit page, generic AI chat (fold into contextual "explain this" instead).
- Telegram: keep, but stop investing; WhatsApp is the channel.

---

## 6. Risks (and the answer)

| Risk | Answer |
|---|---|
| Wrong tax number → user penalty → reputational death | Golden tests, CA review mode, confidence UI, liability-limited terms, professional indemnity insurance |
| Data breach of financial docs | Phase 0 fixes, private storage, encryption, pen-test before Phase 2 scale |
| LLM cost/latency spikes | Provider abstraction, cache, deterministic parsers first (e-invoice QR, structured PDFs), LLM only for the rest |
| GSTN API policy changes | Partner GSP absorbs; keep manual 2B upload path as fallback |
| Big player copies vendor-chase | Speed + CA network + vendor graph data; they're up-market and slow on micro SMB |
| WhatsApp template/policy limits | Utility-category templates, opt-in, rate discipline; email/SMS fallback |

---

## 7. Next 10 actions (start here, in order)

1. [x] Fix C1 in `api/ca`, `api/gstr1`, `api/gstr3b`, `api/reports/pl`, `api/tally`, `api/documents/process`.
2. [x] Require a verified session on the unguarded business routes (C4).
3. [x] Private storage + signed URLs (C3).
4. [x] Add route authentication and tenant isolation tests to CI.
5. [x] Make `CRON_SECRET` mandatory (C8).
6. [x] Replace `sheet.best` GSTIN lookup (C5).
7. [x] LLM provider abstraction + single paid key (C6).
8. [ ] Razorpay subscription + plan/quota models.
9. [ ] Golden tests for GSTR-3B + ITR engine with a CA.
10. [ ] Interview 15 SMB owners + 10 CAs on the "ITC leak + vendor chase" pitch before building Phase 2.
