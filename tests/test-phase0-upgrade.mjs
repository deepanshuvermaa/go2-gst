import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/go2gst_test") {
  throw new Error("Use an isolated localhost database named go2gst_test");
}

const schema = `upgrade_${randomUUID().replaceAll("-", "")}`;
const client = new pg.Client({ connectionString: url.href });
url.searchParams.set("schema", schema);
const migrate = (...args) => execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", ...args], {
  env: { ...process.env, DATABASE_URL: url.href, NO_COLOR: "1" },
  stdio: "inherit",
  timeout: 60_000,
});

await client.connect();
await client.query(`CREATE SCHEMA "${schema}"`);
try {
  await client.query(`SET search_path TO "${schema}"`);
  const initial = await readFile("prisma/migrations/0001_init/migration.sql", "utf8");
  await client.query(initial);
  migrate("resolve", "--applied", "0001_init");

  // Simulate the original app's schema updates that were present in some
  // installations before they were recorded in a Prisma migration.
  const legacyFeatures = await readFile("prisma/migrations/0002_existing_features/migration.sql", "utf8");
  await client.query(legacyFeatures);
  await client.query(`
    INSERT INTO "Organization" (id, name, "inviteCode", "updatedAt") VALUES
      ('solo', 'Solo', 'solo-code', now()), ('shared', 'Shared', 'shared-code', now());
    INSERT INTO "User" (id, phone, role, "organizationId", "telegramChatId", "telegramLinkToken", "updatedAt") VALUES
      ('owner', '+12025550101', 'CLIENT', 'solo', '100', 'old-link-token', now()),
      ('ca', '+12025550102', 'CA', 'shared', NULL, NULL, now()),
      ('client', '+12025550103', 'CLIENT', 'shared', NULL, NULL, now());
    INSERT INTO "Session" (id, "userId", token, "expiresAt") VALUES
      ('normal', 'owner', '2cb14908-af02-4921-be6e-b5739eede814', now() + interval '1 day'),
      ('telegram', 'owner', 'tg_owner_1234567890000', now() + interval '1 day');
    INSERT INTO "Transaction" (id, "userId", "organizationId", "grandTotal", "imageUrl", "updatedAt") VALUES
      ('bill', 'client', 'shared', 420.25, 'https://storage.googleapis.com/legacy/uploads/bill.pdf', now());
    INSERT INTO "ITRComputation" (id, "userId", "assessmentYear", "financialYear", "reconciledInput", "recommendedRegime", "oldRegimeResult", "newRegimeResult", "updatedAt") VALUES
      ('return', 'owner', '2026-27', '2025-26', '{}', 'new', '{}', '{}', now());
  `);

  migrate("deploy");
  const organizations = await client.query('SELECT id, "ownerId" FROM "Organization" ORDER BY id');
  assert.deepEqual(organizations.rows, [{ id: "shared", ownerId: null }, { id: "solo", ownerId: "owner" }]);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM "CAClientLink"')).rows[0].count, 0);
  const users = await client.query('SELECT "firebaseUid", "telegramChatId", "telegramLinkToken" FROM "User" WHERE id = $1', ["owner"]);
  assert.deepEqual(users.rows, [{ firebaseUid: null, telegramChatId: null, telegramLinkToken: null }]);
  const sessions = await client.query('SELECT id, token FROM "Session" ORDER BY id');
  const digest = createHash("sha256").update("2cb14908-af02-4921-be6e-b5739eede814").digest("hex");
  assert.deepEqual(sessions.rows, [{ id: "normal", token: digest }]);
  const bill = await client.query('SELECT "userId", "grandTotal", "imageUrl" FROM "Transaction" WHERE id = $1', ["bill"]);
  assert.deepEqual(bill.rows, [{ userId: "client", grandTotal: "420.25", imageUrl: "https://storage.googleapis.com/legacy/uploads/bill.pdf" }]);
  assert.equal((await client.query('SELECT "userId" FROM "ITRComputation" WHERE id = $1', ["return"])).rows[0].userId, "owner");
  console.log("Verified populated legacy database upgrade");
} finally {
  await client.query(`DROP SCHEMA "${schema}" CASCADE`);
  await client.end();
}
