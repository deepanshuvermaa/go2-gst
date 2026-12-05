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

### 4. Deploy
Railway auto-detects the Dockerfile and deploys. Migrations run automatically on startup.

## Local Development

For an interactive localhost run, use a disposable PostgreSQL database named `go2gst_test`. Set `DATABASE_URL` in the shell to its loopback connection string, then run `npm run db:migrate` and `npm run dev:local`. The local launcher defaults to port 3200 and uses a dedicated development account. It disables payment checkout, external AI, Telegram, and cloud document uploads. For a separate test-mode exercise of sign-in and checkout against local mocks, run `npm run build` and `node scripts/test-firebase-auth.mjs` with the same local database.

```bash
# Install
npm install

# Set up .env (copy from .env.example)
cp .env.example .env

# Run migrations
npx prisma migrate dev

# Start dev server
npm run dev
```

## Product workflow

```text
Upload or scan bill → classify document → extract structured fields → validate GSTIN and tax math → apply correction rules → human review when uncertain → save and export
```

The important design decision is that the model is not the final authority. Extraction is followed by deterministic validation and a reviewable correction path. A failed model call, malformed response, low-confidence field, or validation mismatch must remain visible to the operator.

## Verification status

- **Implemented product surface:** document ingestion, structured extraction pipeline, validation concepts, organization roles, rule management, and export-oriented routes.
- **Founder-demo ready:** the core workflow can be shown end to end with seeded documents and explicit uncertainty states.
- **Before production use:** add and run a full automated test suite, verify tenant isolation, review compliance requirements, harden upload limits and malware handling, configure provider timeouts and retries, and validate generated filing data with qualified GST professionals.

## Key Features

- **Phone OTP Login** via Firebase Auth
- **Multi-stage AI extraction** (Groq/Llama) with validation
- **Correction Rule Engine** — CA can teach the system new rules without code changes
- **Eval Framework** — track extraction accuracy over time
- **Auto vendor tracking** — vendors auto-created from scanned bills
- **GSTR-1/3B generation** — export-ready JSON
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
