import { spawnSync } from "node:child_process";

// Railway cron entrypoint. Never load .env or import the job before approval.
const env = process.env;
const enabled = env.GO2GST_ACCOUNT_DELETIONS_ENABLED;
if (!enabled || enabled === "false") {
  console.log('{"event":"account_deletion_job_disabled"}');
  process.exit(0);
}

function approvedTarget() {
  const required = [
    "RAILWAY_ENVIRONMENT_ID", "RAILWAY_SERVICE_ID", "DATABASE_URL",
    "FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY", "FIREBASE_STORAGE_BUCKET",
  ];
  if (enabled !== "true" || required.some((key) => !env[key]?.trim())) return false;
  if (env.FIREBASE_AUTH_EMULATOR_HOST || env.FIREBASE_STORAGE_EMULATOR_HOST || env.STORAGE_EMULATOR_HOST) return false;
  if (!env.FIREBASE_CLIENT_EMAIL.endsWith(`@${env.FIREBASE_PROJECT_ID}.iam.gserviceaccount.com`)) return false;

  // Restrict the connection to a Railway private endpoint. Reject connection
  // options that could redirect pg away from the reviewed host/database.
  if (!URL.canParse(env.DATABASE_URL)) return false;
  const db = new URL(env.DATABASE_URL);
  if (!["postgres:", "postgresql:"].includes(db.protocol) || !db.username || !db.password ||
      !/^[a-z0-9-]+\.railway\.internal$/.test(db.hostname) || !/^\/[\w-]+$/.test(db.pathname) ||
      (db.search && db.search !== "?schema=public") || db.hash) return false;

  const target = [
    env.RAILWAY_ENVIRONMENT_ID, env.RAILWAY_SERVICE_ID, db.host + db.pathname,
    env.FIREBASE_PROJECT_ID, env.FIREBASE_STORAGE_BUCKET,
  ].join("|");
  return env.GO2GST_DELETION_TARGET === target;
}

if (!approvedTarget()) {
  console.error('{"event":"account_deletion_target_rejected"}');
  process.exit(1);
}

const result = spawnSync("npm", ["run", "jobs:account-deletions"], {
  stdio: "inherit",
  env: { ...env, DOTENV_CONFIG_PATH: "/dev/null" },
});
process.exitCode = result.status ?? 1;
