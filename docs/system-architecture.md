# Go2GST architecture and operations

Next.js serves the UI and API from one standalone deployment. Firebase verifies identities; application sessions and access checks determine which records each user can read or change. Prisma connects to PostgreSQL through `DATABASE_URL`. For setup and verification commands see the [README](../README.md).

Check `/api/health` for process liveness and `/api/ready` for database connectivity. If only readiness fails, check PostgreSQL connectivity and migration status. Neither endpoint checks Firebase, object storage, AI providers or payments. Verify those separately with synthetic records. Test a backup restore before migrating live records.

## Phase 0 operations

### Account ownership and upgrades

Financial records are personal to the account that created them. `Organization.ownerId` identifies the account that controls a business profile. `CAClientLink` grants an accountant's organization read access to a client's purchases after that client signs in with the invited phone number and accepts. At read time PostgreSQL selects the client through the accepted link. A client can revoke that link in Accountant access. Signed object downloads, ITR, bank statements, and profile settings remain available through the owner's session.

Use `npm run db:migrate` to apply the additive migrations. The ownership migration assigns profiles with exactly one legacy member and leaves shared profiles for manual attribution. Review any legacy CA account and provision the `CA` role only after verifying the accountant. Existing role labels and organization assignments came from the prototype. New invitations are required before any accountant can access client purchases.

The first successful phone sign-in after the upgrade binds a legacy account to the verified Firebase user ID. A different Firebase identity presenting the same number requires account recovery. Verify current phone ownership for sensitive legacy accounts before admitting them to staging.

### Private document cutover

1. Suspend the old capture deployment so it cannot create more public objects. Have the environment owner enforce Public Access Prevention on the legacy bucket and review inherited IAM, Firebase Storage rules, and download tokens on all historical uploads, including unreferenced objects. Test an unsigned legacy object request from outside the project. [Google Cloud Public Access Prevention](https://docs.cloud.google.com/storage/docs/public-access-prevention)
2. Configure `FIREBASE_STORAGE_BUCKET` with uniform bucket-level access and explicit Public Access Prevention. The runtime service account needs bucket metadata access and the ability to write, read, and clean up its objects. Keep client Firebase rules closed for the invoice bucket. The app refuses to use a document bucket without both access controls. [Google Cloud uniform bucket-level access](https://docs.cloud.google.com/storage/docs/uniform-bucket-level-access)
3. Configure `FIREBASE_LEGACY_STORAGE_BUCKET` and the service account's legacy read access. After backing up the database, run `npm run db:migrate-documents` to count pending and unmatched references. Use `npm run db:migrate-documents -- --apply` to copy, verify checksums, and update references. The script can be rerun after interrupted copies. Investigate missing or unmatched references through authorized storage inventory. The legacy bucket stays private during the migration and retains its source objects.
4. In staging, download a synthetic bill through the Bills screen as its owner. Check that another account receives HTTP 404 from the download route, the signed URL expires after one minute, and an unsigned request fails. Record the failed unsigned checks for representative legacy and new objects. [Google Cloud signed URLs](https://docs.cloud.google.com/storage/docs/access-control/signed-urls)

### Credentials and rollout

- Keep `AI_PROCESSING_ENABLED=false` until the owner approves the processor list, terms and user notice. Follow the [AI setup](../README.md#ai-setup) to select providers. Both personal and shared requests may include invoice images, OCR text, or chat messages and account context. Review downstream hosts, training and retention policies before enabling any provider. Test with synthetic records first.
- Personal credentials use AES-256-GCM with a random IV and authenticated account and provider IDs. Keep the dedicated encryption secret outside PostgreSQL. The personal key is not included in Settings responses or exports. Account deletion requests immediately remove it. Removal does not revoke the original provider credential.
- Set `TELEGRAM_WEBHOOK_SECRET` and register the matching `secret_token` when configuring the bot. Set `CRON_SECRET` in the scheduler and send it as a bearer header. The migration clears legacy Telegram links created before webhook authentication. Users can reconnect by generating a fresh ten-minute link token in Settings. [Telegram Bot API](https://core.telegram.org/bots/api#setwebhook)
- Use the built standalone server through `npm start`. Monitor `/api/ready`. To export sanitized errors, set `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` to an OTLP/HTTP JSON collector and set `GO2GST_MONITORING_TOKEN` if the collector requires a bearer token. The export contains event names, route templates, HTTP methods, and timestamps. Exercise a controlled failure and verify the alert reaches the operator. [OTLP log transport](https://opentelemetry.io/docs/specs/otlp/)
- Verify a real Firebase phone login, a permitted signed download, and closed access to both buckets in staging using synthetic data. Require a green CI run on the deployed commit before advancing the handoff gate.

### Local billing boundary

The database seeds Free with 25 captures and 50 AI requests per month, and Pro with 250 captures and 500 AI requests. The interim `AI_SHARED_MONTHLY_LIMIT` (default 50) also caps each account, including trials, until pricing is finalized. Counters reset by calendar month in Asia/Kolkata. A capture and its usage counter commit together, including OCR-only previews. Each shared attempt consumes usage before the provider call, including failures. Personal keys do not use shared AI credits. Bulk transaction imports have their own upload limits.

Hosted checkout requires `RAZORPAY_ENABLE_CHECKOUT=true`, server credentials, a configured monthly plan ID, and a webhook secret. The app checks the provider plan against its catalog before starting checkout. The account gets Pro access after a signed captured-payment event and keeps access until the paid window expires. Nonproduction integration tests exercise checkout through a loopback mock with test keys and synthesize the webhook events. [Razorpay webhooks](https://razorpay.com/blog/payment-gateway-webhooks-india)

A one-time 14-day trial uses Pro limits and expires to Free. It does not create a Razorpay subscription. For paid checkout, configure `GO2GST_GST_ISSUER` with the registered issuer's name, address, GSTIN, state code, SAC, and tax rate in basis points. A buyer billing address and state are required. Each captured payment issues one invoice with a financial-year serial and a frozen seller, buyer, tax and amount snapshot. Verify the issuer's GST treatment, invoice format, and any applicable e-invoicing requirements before enabling paid checkout. [CBIC invoice rules](https://cbic-gst.gov.in/gst-invoice-rules.html)

### Account data and deletion

The authenticated JSON export includes profile, business, billing, and financial records without session or invite credentials. Users can download their original bills separately. Deletion requires confirmation and a session issued in the preceding 15 minutes. Pending or paid subscriptions must end and legacy document references must be migrated before a request can proceed.

Deletion revokes sessions and Telegram access immediately. After 24 hours the worker removes private originals, the Firebase identity and account-owned application records. Subscription invoices are retained with the account link cleared. Set and review the applicable accounting retention and backup policy before a live launch. [CBIC accounting records](https://cbic-gst.gov.in/accnt-record-rules.html)

Run `npm run jobs:account-deletions` against the intended database from a daily job. The worker leases up to ten due accounts per run, retries failed work after leases expire, and returns aggregate counts. Keep the worker's Firebase and storage credentials restricted to the intended environment. Local integration tests exercise deletion using synthetic data and the Auth emulator.

## Tax verification

The hand-calculated fixtures check the AY 2026–27 salary rebate boundary and prevent double reversal of blocked credit in the GSTR-3B draft. The draft is based on captured records and requires reconciliation against the GST portal. Independent tax review and broader coverage remain open. [CBDT AY 2026–27 guidance](https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/itr-2/itr-2-faqs) [CBIC Circular 170/02/2022-GST](https://cbic-gst.gov.in/pdf/Circular-170-02-2022-GST.pdf)

## GSTR-2B reconciliation

The authenticated reconciliation route accepts a bounded JSON upload for the account’s configured GSTIN. It stores normalized records under the account, GSTIN and month, and rebuilds the report from current captured purchases. Matching uses the supplier GSTIN, document reference, document type and financial year. Differences in dates and tax heads, duplicate records and amended entries appear for review. Eligible positive shortfalls for the selected month contribute to an estimated exposure. Unsupported nonempty sections suppress the combined estimate. The dashboard supports reopening a month and downloading its differences as CSV.

Supplier drafts are scoped to the owner and grouped by buyer GSTIN, supplier GSTIN and period. Users copy drafts and record sends manually. An imported statement resolves open follow-ups when every referenced document matches in full. Account export includes normalized statements and supplier drafts, and account erasure cascades to both tables. Accountants see monthly purchase counts and statement status for clients with accepted links. The individual client summary includes reconciliation counts and estimated exposure.

## Accountant review and batch reconciliation

An accountant can run reconciliation for up to ten selected clients within a repeatable-read database transaction. Each client must have a current accepted link to that accountant’s organization. The batch returns counts and estimated ITC exposure. Business owners can create supplier drafts for the ten highest-exposure suppliers in a monthly report. Duplicate requests reuse existing drafts.

A client must explicitly submit each month’s GSTR-1 and GSTR-3B draft to an accepted accountant. The database freezes both drafts in one snapshot and allows one pending review per client, GSTIN, and month. The reviewer can approve the snapshot or record a reason for returning it. Later edits to the books can be submitted as a new review. Both parties can download approved drafts while the link is active. The client continues to own the record after revoking access. Revocation takes the same consent lock used before writes and withdraws pending reviews. The account export includes snapshots and decisions, and account deletion cascades to those records.

The GSTR-1 draft uses the ₹1 lakh interstate B2C threshold starting with the August 2024 filing period and ₹2.5 lakh through July 2024. [GST Portal GSTR-1 manual](https://tutorial.gst.gov.in/userguide/returns/Creation_of_Outward_Supplies_Return_in_GSTR-1.htm)
