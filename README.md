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
| `GROQ_API_KEY` | One credential from the approved GroqCloud account |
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
- **Live vision check:** put one fresh `GROQ_API_KEY` in `.env` and run `npm run test:groq`. This opt-in test sends only a generated invoice image to Groq for classification and extraction. It does not use `GROQ_API_KEYS`, save a bill, or change the app's AI setting. Passing one synthetic example is not a real-world accuracy benchmark.
- **Before filing:** validate representative returns in the GSTN offline utility and have a qualified GST professional check the results.

## Key Features

- **Phone OTP Login** via Firebase Auth
- **Multi-stage AI extraction** via Groq with validation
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
