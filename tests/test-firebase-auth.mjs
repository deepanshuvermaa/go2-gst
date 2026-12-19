import { spawnSync } from "node:child_process";

const database = new URL(process.env.DATABASE_URL ?? "");
if (!["127.0.0.1", "localhost"].includes(database.hostname) || database.pathname !== "/go2gst_test") {
  throw new Error("Use an isolated localhost database named go2gst_test");
}

// Firebase CLI can write its script environment to a debug log. Give it only
// the local test database and the variables necessary to run the toolchain.
const env = { DATABASE_URL: database.href, NO_COLOR: "1" };
for (const key of [
  "PATH", "HOME", "USERPROFILE", "SYSTEMROOT", "SYSTEMDRIVE", "COMSPEC",
  "PATHEXT", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "TMPDIR", "JAVA_HOME",
]) {
  if (process.env[key]) env[key] = process.env[key];
}

const command = "npm exec --yes --package=firebase-tools@15.37.0 -- firebase emulators:exec --only auth " +
  '--project demo-go2gst --config tests/firebase-emulator.json "node --test --test-reporter=dot tests/test-tenant-isolation.mjs"';
const result = spawnSync(command, {
  env,
  shell: true,
  windowsHide: true,
  // Includes npm startup, all standalone API tests and emulator shutdown.
  timeout: process.platform === "win32" ? 720_000 : 360_000,
  encoding: "utf8",
});

for (const output of [result.stdout, result.stderr]) {
  for (const line of (output ?? "").split(/\r?\n/)) {
    if (line && !line.includes(" with environment ") && !line.includes("To verify the phone number")) console.log(line);
  }
}
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
