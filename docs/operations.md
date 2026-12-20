# Go2GST launch operations

Assign a primary and backup operator for alerts, backups and deletion. Record UTC timestamps, release IDs, aggregate results and sign-off in a restricted operations log. Never attach dumps, identifiers, object paths, URLs with tokens, or environment values to issues or CI artifacts.

## External uptime

`.github/workflows/uptime.yml` runs from the default branch of a non-fork repository at minutes 07, 22, 37 and 52 UTC. Once merged it targets `https://go2-gst-production.up.railway.app` automatically. Before merging into a different deployment, set **Settings → Secrets and variables → Actions → Variables → `UPTIME_ORIGIN`** to its public HTTPS origin (hostname only; no credentials, path, port or query). Use the final origin, not a redirect. No Railway credentials are needed.

1. Enable Actions and Issues, permit checkout and the workflow's `contents: read` and `issues: write` token permissions. Have on-call operators **Watch → Custom → Issues** and enable failed Actions notifications. Confirm delivery to a monitored inbox; do not assume every maintainer gets scheduled-run emails.
2. Run **Actions → Go2GST uptime → Run workflow** on the default branch. Expect HTTP 200 JSON identifying `go2-gst`, `ok` at `/api/health` and `ready` at `/api/ready`. Each endpoint gets three attempts with a 10-second timeout each and 5/15-second backoffs. No redirects, cookies, app tokens or response bodies in logs.
3. Test failure delivery in a separate non-fork staging repository: set its origin to `https://uptime-test.invalid` and dispatch twice. Confirm red runs and **one** bot incident, then set the staging origin correctly and dispatch again. Expect a recovery comment and automatic close. Never divert the production monitor for this test. Keep the bot marker in the issue intact.
4. If health fails, inspect DNS/TLS, routing, recent deployments and web logs. If only readiness fails, check PostgreSQL availability, connections and migration results. Both green does **not** cover Auth, object access, checkout or AI; test those separately with synthetic accounts. Check workflow logs for checkout or Issues API failures, too.

GitHub schedules can be delayed, dropped or disabled (including after public repo inactivity). Budget runner minutes and use a separate watchdog to page if no completed run arrives for 45 minutes. Runner outages, timeouts and token failures may prevent issue delivery; use an independent monitor for tighter availability targets.

## Daily account erasure — disabled by default

`railway.toml` remains the web config. `railway.account-deletions.toml` is **only** for a separate, private, one-replica Railway service, daily at **02:17 UTC / 07:47 IST**, with no automatic restarts. The wrapper does nothing unless explicitly enabled. **`npm run jobs:account-deletions` itself is destructive and has no dry run.** Never invoke it to check connectivity.

1. In an isolated staging environment first, create an empty service. Select the same reviewed source/release and repository root as web, config file **`/railway.account-deletions.toml`**. Keep automatic deployment off until reviewing the effective config. Confirm the start command is `node scripts/run-account-deletions.mjs`, no migration/web startup or HTTP health check, no public domain, and the cron schedule is on this service alone. Apply migrations through web first.
2. Keep `GO2GST_ACCOUNT_DELETIONS_ENABLED` unset or `false`. A disabled start must report `account_deletion_job_disabled` and exit zero, even without credentials. Do not share this switch or the approval value across services. A deployment or manual start could execute immediately; treat activation as a live run.
3. Before any activation, verify an isolated restore, retention obligations, legacy document migration and a synthetic staging deletion. Use only a dedicated environment-local database role with the required read/update/delete grants and a dedicated Firebase service account for that project with Auth user deletion, bucket metadata read and object deletion on the intended bucket. Supply `DATABASE_URL` (Railway private PostgreSQL reference), `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET` through Railway variables. No `.env`, emulators, payment/AI credentials or backup access. Do not point staging at live resources.
4. **Separate owner approval required.** Review the actual Railway environment ID, worker service ID, private DB host (including port if present) and database name, Firebase project and bucket. The worker-only `GO2GST_DELETION_TARGET` must be a **literal**, independently reviewed pin, not dynamically derived from references. Format: `environment-id|service-id|postgres.railway.internal:5432/railway|project-id|bucket-name`. No password or protocol. The guard only accepts a single-label `*.railway.internal` host with user/password, simple database name and no options except `?schema=public`. Verify the underlying resources and permissions independently; the pin detects configuration drift, not replacement of a database behind the same name.
5. Only after sign-off may the operator set the worker-only enable switch to exactly `true`. To pause, remove the switch and suspend the cron service; confirm no invocation is running before maintenance. A rejected target or nonzero exit requires investigation. Changes to the switch do not undo work in progress.

The CLI handles up to 10 accounts per run after a 24-hour grace period, using 15-minute leases. With a daily schedule allow up to another day before processing, longer with backlog. File deletion and Auth removal precede database cleanup; failures may be partial. Keep one scheduler, let leases expire and resolve the cause before retrying. Do not clear leases or manually delete rows. Retained billing invoices lose their user link. Alert on nonzero exit, `failed > 0`, disabled/skipped runs after activation, no successful aggregate within 26 hours, or repeated full batches. Railway can skip a tick while the previous run is active.

## Back up PostgreSQL and private originals together

Before launch agree on recovery objectives and retention with the data owner. Example targets: at most 24 hours of loss and recovery within four hours. Measure both; use more frequent recovery points if necessary.

1. In Railway's **PostgreSQL volume → Backups**, enable scheduled daily snapshots if supported by the plan. Confirm available retention and a completed snapshot; also snapshot before migrations. Alert on missing, failed or stale backups. A web redeploy is not a DB restore. Volume snapshots do not include Firebase Storage or Auth.
2. Keep a separately encrypted, access-restricted off-service copy. From a trusted private backup runner use a read-only role, matching PostgreSQL client major version and protected libpq service/password files. For a coordinated checkpoint, pause all writers (including imports, webhooks and erasure), drain in-flight writes, then record UTC, release, applied Prisma migrations and aggregate row counts and totals. Queue/reconcile provider events during the pause. Make a custom-format export into a fresh encrypted directory outside the repo:

   ```sh
   set -eu
   umask 077
   pg_dump --dbname='service=go2gst_backup_reader' --format=custom --file=go2gst.dump
   pg_restore --list go2gst.dump > contents.txt
   sha256sum go2gst.dump > go2gst.dump.sha256
   ```

   Keep the checksum and manifest independently protected. Inventory required roles, grants, extensions and versions separately; `pg_dump` is not a cluster or role backup. Never place credentials on the command line.
3. At the same checkpoint inventory the private `FIREBASE_STORAGE_BUCKET` and any legacy bucket, including exact object names, generations, sizes, CRC32C and content metadata. Use Cloud Storage version retention/soft delete plus a **separate** restricted backup bucket/project, not a delete-mirroring sync. Copy the recorded generations with create-only preconditions; verify every size/checksum against the manifest. Keep writes paused until copies are secured or the exact recorded generations are protected through copy completion. A DB dump only stores references. Resume writers and reconcile queued events; mark the checkpoint usable only after both halves verify.
4. Enforce Public Access Prevention, uniform bucket-level access, closed client rules and least-privilege IAM on all private copies. Review inherited grants and remove download tokens. Keep backups inaccessible to runtime/deletion identities. Escrow `AI_KEY_ENCRYPTION_KEY` separately with version history and test recovery using synthetic credentials. Maintain a separate approved Firebase Auth recovery plan. Set expiry for dumps, snapshots, noncurrent objects and copies per policy; guard against restoring previously erased accounts or credentials.

## Restore verification

**Offline rehearsal:** with Node 22 and a local Linux Docker engine containing a trusted `postgres:16` image, run `node scripts/restore-drill.mjs`. It refuses to pull an image. It applies repository migration SQL, seeds a synthetic user, bill and matching private file, dumps and restores into a second database and directory, then checks ownership, amount, path and checksums. No host mounts, network or app configuration. This exercises the tooling, not real backup recoverability, Prisma migration history or cloud permissions.

**Operator drill before launch, monthly and after material changes:**

1. Use an authorized, isolated recovery environment without public access, outbound integrations, jobs, real sign-in or production write credentials. Restore only approved backups. Check archive provenance and checksum before executing any SQL. Never restore over a live volume or attach web to a snapshot. If Railway cannot restore a snapshot to an isolated target, use the independent export and separately arrange a safe provider-level drill.
2. Provision a fresh, empty matching PostgreSQL instance with required extensions and a restricted owner. Have a second operator confirm that the `go2gst_restore_only` libpq service is the disposable target and cannot reach production. From the isolated recovery runner:

   ```sh
   set -eu
   sha256sum -c go2gst.dump.sha256
   pg_restore --dbname='service=go2gst_restore_only' --exit-on-error --single-transaction --no-owner --no-acl go2gst.dump
   ```

   Recreate reviewed grants separately. Compare `_prisma_migrations`, counts for `User`, `Transaction`, `LineItem` and `BillingInvoice`, and financial sums to the checkpoint. Check owner relationships, orphan counts and invoice sequence continuity. Do not run new migrations first.
3. Restore the matching generations to a **new** locked bucket under the original keys. Verify all sizes and CRC32C values and match every non-null `Transaction.imageUrl` to its owner-specific `private/personal/users/…` or `private/orgs/…/users/…` prefix and object. Reconcile legacy references separately. Confirm unsigned access fails. In synthetic staging verify owner download, non-owner 404 and expiry of signed links after 60 seconds.
4. Record checkpoint age, recovery duration, mismatches and pass/fail. Fail the drill on missing data, public exposure or missed targets. Quarantine failures, remediate and repeat. Securely expire the recovery resources and temporary files. Actual cutover requires separate owner approval, reconciliation of post-checkpoint erasures and payment events, session invalidation and a rollback plan before opening traffic or restarting jobs.
