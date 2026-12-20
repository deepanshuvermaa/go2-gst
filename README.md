# Go2GST

Go2GST helps Indian businesses capture invoices, check GST identifiers and totals, reconcile purchases against GSTR-2B, and prepare GSTR-1 and GSTR-3B drafts for accountant review. Extraction can use AI; review the results before filing.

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
| `AI_SHARED_MONTHLY_LIMIT` | Shared request ceiling per account per Indian calendar month. Defaults to 220; lower values pause new Pro sales. |
| `AI_PROCESSING_ENABLED` | False by default. See [credentials and rollout](docs/system-architecture.md#credentials-and-rollout) before enabling. |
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

Run `npm run check:launch` inside the target environment. The default checks paid-launch configuration without printing values, contacting providers, or loading a local `.env`. For an approval-only, checkout-disabled pilot use `npm run check:launch -- --pilot`. Configure and verify your admin account before requiring approval. Add `--verify-services` to either command for read-only database, private bucket and (for payment environments) Razorpay plan checks. A failed check returns a nonzero exit.

See [launch operations](docs/operations.md) for alerts, the separate deletion worker and backup verification, and [billing](docs/system-architecture.md#local-billing-boundary) for checkout and pricing. Run `npm run pricing` to model unit costs and `npm run test:restore` for the isolated Docker rehearsal. Confirm OTP, uploads, deletion, payment and cancellation on staging before enabling them for users.

## AI setup

1. After checking data retention, training, cost and commercial-use terms, set `AI_PROVIDERS` to the approved subset of `groq,gemini,nvidia,openrouter,cerebras`. This list controls both personal choices and shared fallback order. Cerebras handles text and digital PDFs only. OpenRouter defaults to `openrouter/free` with data collection denied and required parameters enforced; suitable hosts may be unavailable. A free tier does not guarantee free or compliant use of financial records.
2. For each shared provider use either `<PROVIDER>_API_KEY` for one key or `<PROVIDER>_API_KEYS` for comma-separated fresh keys from the same approved account. Example: `GEMINI_API_KEYS`. Do not set both. Rotation is round-robin per server process, not a way to retry rate-limited calls. Optional model overrides use `<PROVIDER>_TEXT_MODEL` and `<PROVIDER>_VISION_MODEL`. No provider credential is needed on the server for personal-only access.
3. Generate **one dedicated secret** with `openssl rand -base64 32` in a private terminal. Store it as `AI_KEY_ENCRYPTION_KEY` in Railway and back it up separately from the database. Keep it stable across deployments and replicas. Replacing it without migrating credentials requires users to enter their keys again. Never paste secrets in chat or commit them. Saving personal keys is disabled if this secret is absent.
4. Set `AI_PROCESSING_ENABLED=true` only when ready. In Settings or the dashboard guide, users can save one personal key and opt out of shared fallback. Go2GST tries it first. Network failures, timeouts, 5xx errors or missing image support can use approved backup providers. Authentication failures and rate limits stop the call. Without a personal key the shared allowance applies directly. Each outbound shared attempt is reserved atomically before sending, including failures. A normal invoice takes two calls. The lower of the account/plan allowance and the operator ceiling applies; zero disables shared calls. Personal requests do not use shared credits. Document capture limits still apply.

## Local Development

Set `DATABASE_URL` in the shell to a disposable PostgreSQL database named `go2gst_test` on localhost. The local launcher defaults to port 3200 and uses a dedicated development account. It disables payment checkout, external AI, Telegram, and cloud document uploads.

```bash
npm ci
npm run db:migrate
npm run dev:local
```

## Verification

- `npm run lint` checks types and unused declarations. `npm test` runs the invoice fixtures and unit tests.
- `npm run benchmark -- <private-cases.json>` checks [invoice accuracy](docs/benchmark.md) offline. Do not commit private cases or unredacted documents.
- `npm run test:db` tests a legacy upgrade and invoice capture. Run `npm run build` before `npm run test:app` for the standalone API, Firebase Auth emulator and mocked checkout tests. Both suites require the migrated local database above. See [Verify](.github/workflows/verify.yml) for the CI sequence.
- **Optional live vision check:** set a fresh `GROQ_TEST_API_KEY` in `.env` and run `npm run test:vision -- groq`, or use `npm run test:vision -- gemini` with `GEMINI_TEST_API_KEY` (also supports `nvidia` and `openrouter`). The test accepts a single provider key if the test key is absent. It sends a generated image only to that provider, never uses a list or backup, and does not save a bill. Passing one example is not a real-world accuracy benchmark.
- **Before filing:** validate representative returns in the GSTN offline utility and have a qualified GST professional check the results.
