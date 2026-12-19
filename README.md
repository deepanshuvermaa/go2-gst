# Go2GST

**Working product demo — AI-assisted GST document operations for Indian businesses.**

Go2GST turns a scanned bill into structured, reviewable GST data. It is designed around a real accounting workflow: ingest a document, extract fields, validate arithmetic and GST identifiers, apply correction rules, review uncertainty, and export data for downstream filing. The system is a working product demonstration; production use requires organization-specific compliance review, provider configuration, and a verified filing workflow.

## Architecture

```
User → Scan Bill → 4-Stage AI Pipeline → Correction Rules → Save to DB
                   ├─ Stage 1: Classify (doc type)
                   ├─ Stage 2: Extract (LLM structured output)
                   ├─ Stage 3: Validate (GSTIN, math, tax consistency)
                   └─ Stage 4: Decide (ITC eligibility, supply type)
```

## Deploy to Railway

### 1. Create Railway Project
- Go to [railway.app](https://railway.app)
- New Project → Deploy from GitHub repo

### 2. Add PostgreSQL
- Click "+ New" → Database → PostgreSQL
- Railway auto-sets `DATABASE_URL`

### 3. Set Environment Variables

| Variable | Where to get it |
|----------|----------------|
| `AI_PROVIDERS` | Approved providers in order. Default `groq`. See AI setup below. |
| `AI_KEY_ENCRYPTION_KEY` | Dedicated server secret for storing personal credentials; never a provider key. |
| `AI_SHARED_MONTHLY_LIMIT` | Interim ceiling on shared requests per account per Indian calendar month (default 50). |
| `AI_PROCESSING_ENABLED` | False by default. See the [security handoff](docs/system-architecture.md#phase-0-operations) before enabling. |
| `FIREBASE_STORAGE_BUCKET` | Private Cloud Storage bucket with public access prevention and uniform bucket-level access |
| `TELEGRAM_WEBHOOK_SECRET` | Telegram `setWebhook` secret for the configured bot |
| `CRON_SECRET` | Secret sent via the reminder scheduler's bearer header |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Console → Project Settings → Web App |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Same |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Same |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Same |
| `FIREBASE_PROJECT_ID` | Firebase Console → Service Accounts |
| `FIREBASE_CLIENT_EMAIL` | Same (from JSON key file) |
| `FIREBASE_PRIVATE_KEY` | Same (from JSON key file, keep `\n` escapes) |
| `NEXT_PUBLIC_APP_URL` | Your Railway domain (e.g. `https://go2gst.up.railway.app`) |

For paid launch, use the exact JSON field names in `.env.example` for `GO2GST_LEGAL` and `GO2GST_GST_ISSUER`. Confirm that the published grievance and support contacts are monitored. Configure the live Razorpay key pair, monthly plan ID and webhook secret in the target environment. Enable checkout only after confirming the plan amount and testing the billing lifecycle in test mode. Do not commit `.env`.

### 4. Deploy
Railway uses Railpack and `railway.toml`. Startup runs migrations before serving traffic. `/api/ready` checks database connectivity only.

Run `npm run check:launch` inside the target environment. It checks configuration without printing values, contacting providers, or loading a local `.env`. Missing paid-launch configuration causes a nonzero exit. This is not a replacement for testing production sign-in, private storage, checkout and refunds, a database restore, or GSTN acceptance.

## AI setup

1. After checking data retention, training, cost and commercial-use terms, set `AI_PROVIDERS` to the approved subset of `groq,gemini,nvidia,openrouter,cerebras`. This list controls both personal choices and shared fallback order. Cerebras handles text and digital PDFs only. OpenRouter defaults to `openrouter/free` with data collection denied and required parameters enforced; suitable hosts may be unavailable. A free tier does not guarantee free or compliant use of financial records.
2. For each shared provider use either `<PROVIDER>_API_KEY` for one key or `<PROVIDER>_API_KEYS` for comma-separated fresh keys from the same approved account. Example: `GEMINI_API_KEYS`. Do not set both. Rotation is round-robin per server process, not a way to retry rate-limited calls. Optional model overrides use `<PROVIDER>_TEXT_MODEL` and `<PROVIDER>_VISION_MODEL`. No provider credential is needed on the server for personal-only access.
3. Generate **one dedicated secret** with `openssl rand -base64 32` in a private terminal. Store it as `AI_KEY_ENCRYPTION_KEY` in Railway and back it up separately from the database. Keep it stable across deployments and replicas. Replacing it without migrating credentials requires users to enter their keys again. Never paste secrets in chat or commit them. Saving personal keys is disabled if this secret is absent.
4. Set `AI_PROCESSING_ENABLED=true` only when ready. In Settings or the dashboard guide, users can save one personal key and opt out of shared fallback. Go2GST tries it first. Network failures, timeouts, 5xx errors or missing image support can use approved backup providers. Authentication failures and rate limits stop the call. Without a personal key the shared allowance applies directly. Each outbound shared attempt is reserved atomically before sending, including failures. A normal invoice takes two calls. The lower of the account/plan allowance and interim ceiling applies; zero disables shared calls. Personal requests do not use shared credits. Document capture limits still apply.

## Local Development

For an interactive localhost run, use a disposable PostgreSQL database named `go2gst_test`. Set `DATABASE_URL` in the shell to its loopback connection string, then run `npm run db:migrate` and `npm run dev:local`. The local launcher defaults to port 3200 and uses a dedicated development account. It disables payment checkout, external AI, Telegram, and cloud document uploads. For a separate test-mode exercise of sign-in and checkout against local mocks, run `npm run build` and `node scripts/test-firebase-auth.mjs` with the same local database.

```bash
# Install
npm install

# Set DATABASE_URL in your shell to the isolated localhost go2gst_test database first.
npm run db:migrate
npm run dev:local
```

## Product workflow

```text
Upload or scan bill → classify document → extract structured fields → validate GSTIN and tax math → apply correction rules → save with warnings → review and correct → export
```

The important design decision is that the model is not the final authority. Extraction is followed by deterministic validation and a reviewable correction path. A failed model call, malformed response, low-confidence field, or validation mismatch must remain visible to the operator.

## Verification status

- **Implemented product surface:** document ingestion, structured extraction pipeline, validation concepts, organization roles, rule management, and export-oriented routes.
- **Founder-demo ready:** the core workflow can be shown end to end with seeded documents and explicit uncertainty states.
- **Automated checks:** `npm test` exercises the invoice pipeline with simulated replies. GitHub Verify also runs financial tests, a production build, API workflows against disposable Postgres and Firebase emulator tests.
- **Live vision check:** set a fresh `GROQ_TEST_API_KEY` in `.env` and run `npm run test:groq`, or use `npm run test:vision -- gemini` with `GEMINI_TEST_API_KEY` (also supports `nvidia` and `openrouter`). The test accepts a single provider key if the test key is absent. It sends a generated image only to that provider, never uses a list or backup, and does not save a bill. Passing one example is not a real-world accuracy benchmark.
- **Before filing:** validate representative returns in the GSTN offline utility and have a qualified GST professional check the results.

## Key Features

- **Phone OTP Login** via Firebase Auth
- **Multi-stage AI extraction** with personal keys, shared fallback and validation
- **Correction Rule Engine** — CA can teach the system new rules without code changes
- **Eval Framework** — track extraction accuracy over time
- **Auto vendor tracking** — vendors auto-created from scanned bills
- **GSTR-1 JSON and GSTR-3B worksheet** — review before filing on the GST portal
- **Multi-user** — org-based data isolation with role-based access (Client/CA/Admin)

## Demo walkthrough

1. Upload a sample invoice.
2. Show the four-stage extraction pipeline and the structured result.
3. Trigger a validation mismatch or malformed model response.
4. Correct the field through the rule/review path.
5. Show the audit trail and export output.

## API Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/api/extract` | POST | Upload + extract + save bill |
| `/api/transactions` | GET | List bills with pagination |
| `/api/vendors` | GET | List vendors |
| `/api/settings` | GET/PUT | Org profile |
| `/api/rules` | GET/POST/DELETE | Correction rules (CA only) |
| `/api/eval` | GET/POST | Run eval / save ground truth |
| `/api/gstr1` | POST | Generate GSTR-1 |
| `/api/gstr3b` | POST | Generate GSTR-3B |
| `/api/auth/session` | POST | Login |
| `/api/auth/logout` | POST | Logout |
