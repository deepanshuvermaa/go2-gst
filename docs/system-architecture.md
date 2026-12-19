# Go2 GST — System Architecture and Operational Design

> **Disclosure boundary:** This document is safe for repository publication. It contains no credentials, secrets, personal records, private endpoints, raw logs, cookies, phone numbers, customer data, or proprietary prompt text. Environment variable names and route names are included only where they describe an engineering contract; values are intentionally omitted.

## 1. Product boundary and business context

Go2 GST is a browser application for Indian business finance workflows: invoice preparation, document import, GST-oriented calculations, reports, vendor and transaction handling, and assisted financial-document processing. The repository uses Next.js, Prisma, Firebase authentication, and optional Groq/LLM-assisted features. The product can make arithmetic and workflow decisions, but it must not present itself as a statutory authority or replace professional review.

The project builds with `output: standalone`. The production process is `node .next/standalone/server.js`, not `next start -p $PORT`. The local deployment contract now includes public `GET /api/health` and database-aware `GET /api/ready`; both are allow-listed in `src/middleware.ts`. Protected business routes continue to require authentication. The repository's `src/lib/db.ts` creates a Prisma client with the PostgreSQL adapter using `DATABASE_URL`.

Non-goals are autonomous filing without user review, unrestricted handling of arbitrary documents, storing credentials in browser code, and claiming legal/tax certification. AI-assisted extraction is a convenience layer; deterministic validation and visible uncertainty must remain available when the model is unavailable.

## 2. Topology and request flow

The Next.js App Router hosts UI pages and route handlers under `src/app/api`. `src/middleware.ts` protects application and business API paths while permitting login/session support, Telegram integration where configured, manifests/service-worker resources, `/api/health`, and `/api/ready`. Prisma provides the relational boundary. Firebase supplies identity; the server must convert that identity into an application user and organization authorization decision before reading business data.

```mermaid
flowchart LR
  User[Business user / CA operator] --> UI[Next.js App Router]
  UI --> Middleware[src/middleware.ts]
  Middleware --> Auth[Firebase session verification]
  Auth --> Routes[Invoice, GST, ITR, vendor, document, report routes]
  Routes --> Prisma[Prisma client]
  Prisma --> DB[(PostgreSQL)]
  Routes --> OCR[Document/OCR pipeline]
  Routes --> LLM[Optional Groq/LLM assistance]
  Routes --> Export[PDF/JSON/report export]
  Health[/api/health] --> Middleware
  Ready[/api/ready] --> Prisma
```

The route inventory compiled during the local build includes authentication/session, audit, bank statement, CA, reports, chat, document processing/search, export/extract, financials, GSTIN, GSTR1, GSTR3B, HSN, imports, invoices, ITR, insights, rules, segregation, Tally, transactions, and vendors. This is a broad surface; each route needs a tenant and role matrix before public launch.

| Endpoint class | Auth expectation | Safe operational contract |
|---|---|---|
| `/api/health` | Public | Returns `{ status: "ok", service: "go2-gst" }`; liveness only. |
| `/api/ready` | Public | Runs a database query and returns 503 with `database_unavailable` when unavailable. |
| `/api/auth/session` | Public/session | Establishes or reports application session state. |
| Invoice/GST/report routes | Protected | Require verified identity and organization authorization. |
| Document processing/search | Protected | Enforce size, type, timeout, retention, and prompt-injection boundaries. |

## 3. Data layer and consistency

Prisma schema files under `prisma` are authoritative for organization, user, invoice, vendor, transaction, document, reporting, and tax-workflow entities. The exact field and relation names must be read from the deployed schema during migration review; this document does not publish a made-up database listing. The central invariant is organization isolation: every business row must be reachable only through a verified organization membership, and every query must include the organization constraint.

Invoice creation should be transactional across header, line items, tax calculations, and audit entry. A generated PDF or export is an artifact derived from committed state; it should not be used as the source of truth. Imports need a staging state so malformed or duplicate rows can be reviewed before commit. Document processing should record status, extractor version, validation errors, and whether a human accepted the result.

Readiness currently proves a Prisma database query, not migration parity, Firebase reachability, object storage, OCR provider health, or LLM availability. Those dependencies should have independent diagnostics. Migration rollback and backup restore must be tested against the same PostgreSQL version and adapter configuration used by Railway.

## 4. Authentication, APIs, and security

Firebase authentication is an identity provider, not a complete authorization policy. The application must verify the session server-side, resolve organization membership, apply role permissions, and record authorization failures without leaking whether another organization's record exists. The middleware's public path list should remain short and reviewed whenever a new route is added.

Errors should distinguish validation failure, authentication failure, authorization failure, conflict, provider timeout, unsupported document, calculation rejection, and persistence failure. Return stable codes and request IDs. Never return Firebase tokens, Prisma connection strings, OCR raw payloads, model prompts, or provider responses containing personal records.

Document upload requires byte limits, MIME validation, decompression limits, virus/macro handling where relevant, and a retention policy. OCR and model output are untrusted. Prompt instructions in invoices, PDFs, bank statements, or vendor text must not override system policy. AI output should be schema-validated and labelled as extracted or suggested until accepted.

Tax calculations need deterministic fixtures for rounding, interstate/intrastate distinctions, reverse charge, credit notes, GSTIN boundary cases, missing rates, and currency/decimal precision. Any professional or legal disclaimer belongs in the product UI and operational documentation.

## 5. Failure modes and recovery

A database outage should make `/api/ready` fail while `/api/health` remains 200. Protected routes must fail closed rather than return empty business data. Firebase verification failure must not be converted into an anonymous organization context. OCR timeouts should create a retryable document state; model timeouts should fall back to deterministic validation or a human review state.

Important edge cases include duplicate invoice numbers within an organization, credit notes linked to missing invoices, GSTIN lookup timeout, decimal rounding differences between preview and export, document page limits, malformed Tally imports, duplicate bank transactions, partially processed uploads, and a user losing organization membership between page load and submit. Every retry path must be idempotent.

Recovery starts with the health/readiness pair, application logs filtered by request ID, database migration status, Firebase configuration check, and a read-only fixture. Operators should be able to identify whether an error came from identity, organization authorization, calculation, extraction, model assistance, or persistence.

## 6. Operations and deployment

The verified local gates are Next build, TypeScript lint through `tsc --noEmit`, two invoice fixtures, standalone server boot, public `/api/health` HTTP 200, database-aware `/api/ready` HTTP 200 with the configured local database, and a protected invoice route returning HTTP 401 without authentication. These checks do not prove organization isolation or statutory correctness.

```bash
npm ci
npm run lint
npm run build
node .next/standalone/server.js
curl -i http://localhost:3200/api/health
curl -i http://localhost:3200/api/ready
curl -i http://localhost:3200/api/invoices/generate
```

Telemetry should include request ID, route, organization ID hash, status, duration, database query failures, auth failures, document size/type rejection, OCR duration, model usage, export generation, and audit events. Do not log full invoices, bank statements, tax IDs, or credentials. Initial latency targets should be measured per route; document/OCR processing should report job duration separately from HTTP request time.

## 7. Trade-offs and launch decision

Next.js keeps UI and route handlers in one deployable artifact, which simplifies Railway deployment but increases the importance of route-level authorization discipline. Prisma provides migrations and typed access while the PostgreSQL adapter remains a runtime dependency. Firebase avoids implementing password storage but does not eliminate tenant/RBAC work. Groq/LLM assistance can shorten manual extraction but introduces cost, availability, and prompt-injection risks.

The standalone output is the correct production artifact for the current configuration. The app should be launched only after staging Firebase credentials, PostgreSQL migration/restore, organization isolation, invoice/credit-note lifecycle, export parity, rate limits, audit logging, AI-disabled operation, and professional tax review are complete.

## Evidence ledger

| Evidence | Source or command | Result |
|---|---|---|
| Runtime configuration | `next.config.ts`, `package.json` | Standalone output and `node .next/standalone/server.js` start contract. |
| Database | `src/lib/db.ts`, `prisma` | Prisma PostgreSQL adapter using `DATABASE_URL`. |
| Auth boundary | `src/middleware.ts` | Public path allowlist; business routes remain protected. |
| Health contract | `src/app/api/health/route.ts` | Public liveness route returned HTTP 200. |
| Readiness contract | `src/app/api/ready/route.ts` | Database-aware readiness route compiled and responded. |
| Local validation | Build, TypeScript lint, invoice fixtures | Passed; staging auth/tenant acceptance remains open. |

## Known gaps

Phase 0 tests check organization isolation, AI-disabled document processing, and rate limits against a production build and PostgreSQL. Live Firebase and bucket verification, backup restore, invoice and credit-note lifecycle, calculation review, and Railway staging remain launch gates.

## Phase 0 operations

Financial records are personal to the account that created them. `Organization.ownerId` identifies the account that controls a business profile. `CAClientLink` grants an accountant's organization read access to a client's purchases after that client signs in with the invited phone number and accepts. At read time PostgreSQL selects the client through the accepted link. A client can revoke that link in Accountant access. Signed object downloads, ITR, bank statements, and profile settings remain available through the owner's session.

Use `npm run db:migrate` to apply the additive migrations. The ownership migration assigns profiles with exactly one legacy member and leaves shared profiles for manual attribution. Review any legacy CA account and provision the `CA` role only after verifying the accountant. Existing role labels and organization assignments came from the prototype. New invitations are required before any accountant can access client purchases.

The first successful phone sign-in after the upgrade binds a legacy account to the verified Firebase user ID. A different Firebase identity presenting the same number requires account recovery. Verify current phone ownership for sensitive legacy accounts before admitting them to staging.

### Private document cutover

1. Suspend the old capture deployment so it cannot create more public objects. Have the environment owner enforce Public Access Prevention on the legacy bucket and review inherited IAM, Firebase Storage rules, and download tokens on all historical uploads, including unreferenced objects. Test an unsigned legacy object request from outside the project. [Google Cloud Public Access Prevention](https://docs.cloud.google.com/storage/docs/public-access-prevention)
2. Configure `FIREBASE_STORAGE_BUCKET` with uniform bucket-level access and explicit Public Access Prevention. The runtime service account needs bucket metadata access and the ability to write, read, and clean up its objects. Keep client Firebase rules closed for the invoice bucket. The app refuses to use a document bucket without both access controls. [Google Cloud uniform bucket-level access](https://docs.cloud.google.com/storage/docs/uniform-bucket-level-access)
3. Configure `FIREBASE_LEGACY_STORAGE_BUCKET` and the service account's legacy read access. After backing up the database, run `npx tsx scripts/migrate-legacy-documents.ts` to count pending and unmatched references. Use `--apply` to copy, verify checksums, and update references. The script can be rerun after interrupted copies. Investigate missing or unmatched references through authorized storage inventory. The legacy bucket stays private during the migration and retains its source objects.
4. In staging, download a synthetic bill through the Bills screen as its owner. Check that another account receives HTTP 404 from the download route, the signed URL expires after one minute, and an unsigned request fails. Record the failed unsigned checks for representative legacy and new objects. [Google Cloud signed URLs](https://docs.cloud.google.com/storage/docs/access-control/signed-urls)

### Credentials and rollout

- Keep `AI_PROCESSING_ENABLED=false` until the owner approves the processor list, terms and user notice. Follow the [AI setup](../README.md#ai-setup) to select providers. Both personal and shared requests may include invoice images, OCR text, or chat messages and account context. Review downstream hosts, training and retention policies before enabling any provider. Test with synthetic records first.
- Personal credentials use AES-256-GCM with a random IV and authenticated account and provider IDs. Keep the dedicated encryption secret outside PostgreSQL. The personal key is not included in Settings responses or exports. Account deletion requests immediately remove it. Removal does not revoke the original provider credential.
- Set `TELEGRAM_WEBHOOK_SECRET` and register the matching `secret_token` when configuring the bot. Set `CRON_SECRET` in the scheduler and send it as a bearer header. The migration clears legacy Telegram links created before webhook authentication. Users can reconnect by generating a fresh ten-minute link token in Settings. [Telegram Bot API](https://core.telegram.org/bots/api#setwebhook)
- Use the built standalone server through `npm start`. Monitor `/api/ready`. To export sanitized errors, set `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` to an OTLP/HTTP JSON collector and set `GO2GST_MONITORING_TOKEN` if the collector requires a bearer token. The export contains event names, route templates, HTTP methods, and timestamps. Exercise a controlled failure and verify the alert reaches the operator. [OTLP log transport](https://opentelemetry.io/docs/specs/otlp/)
- Verify a real Firebase phone login, a permitted signed download, and closed access to both buckets in staging using synthetic data. Require a green CI run on the deployed commit before advancing the handoff gate.

To reproduce the integration tests locally, point `DATABASE_URL` at a disposable localhost PostgreSQL database named `go2gst_test`, then run the commands below. The upgrade test creates and drops an isolated schema. The integration suite starts and stops its own standalone server and uses a Firebase demo project with synthetic OTPs. [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)

```sh
npm run db:migrate
node scripts/test-phase0-upgrade.mjs
node --import tsx --test scripts/test-operational-errors.mjs scripts/test-ai-provider.mjs scripts/test-financial-calculations.mjs scripts/test-gstr2b.mjs
npm run build
node scripts/test-firebase-auth.mjs
```

### Local billing boundary

The database seeds Free with 25 captures and 50 AI requests per month, and Pro with 250 captures and 500 AI requests. The interim `AI_SHARED_MONTHLY_LIMIT` (default 50) also caps each account, including trials, until pricing is finalized. Counters reset by calendar month in Asia/Kolkata. A capture and its usage counter commit together, including OCR-only previews. Each shared attempt consumes usage before the provider call, including failures. Personal keys do not use shared AI credits. Bulk transaction imports have their own upload limits.

Hosted checkout requires `RAZORPAY_ENABLE_CHECKOUT=true`, server credentials, a configured monthly plan ID, and a webhook secret. The app checks the provider plan against its catalog before starting checkout. The account gets Pro access after a signed captured-payment event and keeps access until the paid window expires. Nonproduction integration tests exercise checkout through a loopback mock with test keys and synthesize the webhook events. [Razorpay webhooks](https://razorpay.com/blog/payment-gateway-webhooks-india)

A one-time 14-day trial uses Pro limits and expires to Free. It does not create a Razorpay subscription. For paid checkout, configure `GO2GST_GST_ISSUER` with the registered issuer's name, address, GSTIN, state code, SAC, and tax rate in basis points. A buyer billing address and state are required. Each captured payment issues one invoice with a financial-year serial and a frozen seller, buyer, tax and amount snapshot. Verify the issuer's GST treatment, invoice format, and any applicable e-invoicing requirements before enabling paid checkout. [CBIC invoice rules](https://cbic-gst.gov.in/gst-invoice-rules.html)

### Account data and deletion

The authenticated JSON export includes profile, business, billing, and financial records without session or invite credentials. Users can download their original bills separately. Deletion requires confirmation and a session issued in the preceding 15 minutes. Pending or paid subscriptions must end and legacy document references must be migrated before a request can proceed.

Deletion revokes sessions and Telegram access immediately. After 24 hours the worker removes private originals, the Firebase identity and account-owned application records. Subscription invoices are retained with the account link cleared. Set and review the applicable accounting retention and backup policy before a live launch. [CBIC accounting records](https://cbic-gst.gov.in/accnt-record-rules.html)

Run `node --import tsx scripts/process-account-deletions.ts` against the intended database from a daily job. The worker leases up to ten due accounts per run, retries failed work after leases expire, and returns aggregate counts. Keep the worker's Firebase and storage credentials restricted to the intended environment. Local integration tests exercise deletion using synthetic data and the Auth emulator.

The first hand-calculated fixtures check the AY 2026–27 salary rebate boundary and prevent double reversal of blocked credit in the GSTR-3B draft. The draft is based on captured records and requires reconciliation against the GST portal. Independent tax review and broader coverage remain open. [CBDT AY 2026–27 guidance](https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/itr-2/itr-2-faqs) [CBIC Circular 170/02/2022-GST](https://cbic-gst.gov.in/pdf/Circular-170-02-2022-GST.pdf)

## GSTR-2B reconciliation

The authenticated reconciliation route accepts a bounded JSON upload for the account’s configured GSTIN. It stores normalized records under the account, GSTIN and month, and rebuilds the report from current captured purchases. Matching uses the supplier GSTIN, document reference, document type and financial year. Differences in dates and tax heads, duplicate records and amended entries appear for review. Eligible positive shortfalls for the selected month contribute to an estimated exposure. Unsupported nonempty sections suppress the combined estimate. The dashboard supports reopening a month and downloading its differences as CSV.

Supplier drafts are scoped to the owner and grouped by buyer GSTIN, supplier GSTIN and period. Users copy drafts and record sends manually. An imported statement resolves open follow-ups when every referenced document matches in full. Account export includes normalized statements and supplier drafts, and account erasure cascades to both tables. Accountants see monthly purchase counts and statement status for clients with accepted links. The individual client summary includes reconciliation counts and estimated exposure.

## Accountant review and batch reconciliation

An accountant can run reconciliation for up to ten selected clients within a repeatable-read database transaction. Each client must have a current accepted link to that accountant’s organization. The batch returns counts and estimated ITC exposure. Business owners can create supplier drafts for the ten highest-exposure suppliers in a monthly report. Duplicate requests reuse existing drafts.

A client must explicitly submit each month’s GSTR-1 and GSTR-3B draft to an accepted accountant. The database freezes both drafts in one snapshot and allows one pending review per client, GSTIN, and month. The reviewer can approve the snapshot or record a reason for returning it. Later edits to the books can be submitted as a new review. Both parties can download approved drafts while the link is active. The client continues to own the record after revoking access. Revocation takes the same consent lock used before writes and withdraws pending reviews. The account export includes snapshots and decisions, and account deletion cascades to those records.

The GSTR-1 draft uses the ₹1 lakh interstate B2C threshold starting with the August 2024 filing period and ₹2.5 lakh through July 2024. [GST Portal GSTR-1 manual](https://tutorial.gst.gov.in/userguide/returns/Creation_of_Outward_Supplies_Return_in_GSTR-1.htm)
