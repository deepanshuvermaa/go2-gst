// Synthetic only: no database URL, backup file, host mount, image pull or network.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../prisma/migrations/", import.meta.url);
const migrations = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d+_[\w-]+$/.test(entry.name))
  .map((entry) => entry.name)
  .sort();
if (!migrations.length) throw new Error("Missing migrations");
const sql = migrations.map((name) =>
  readFileSync(new URL(`${name}/migration.sql`, root), "utf8").replace(/^\uFEFF/, ""),
).join("\n");

const key = "private/personal/users/drill/00000000-0000-4000-8000-000000000001";
const drill = `
set -euo pipefail
cd /drill
export PGHOST=/drill PGDATA=/drill/pg
initdb -A trust -E UTF8 --no-locale > /dev/null
pg_ctl -l /drill/server.log -o "-k /drill -c listen_addresses=''" -w start
trap 'pg_ctl -m fast -w stop' EXIT
createdb fixture
psql -Xq -v ON_ERROR_STOP=1 -d fixture <<'GO2GST_SQL'
${sql}
INSERT INTO "User" (id,phone,"updatedAt") VALUES ('drill','synthetic',now());
INSERT INTO "Transaction" (id,"userId","grandTotal","imageUrl","updatedAt")
  VALUES ('bill','drill',420.25,'${key}',now());
GO2GST_SQL
mkdir -p private/personal/users/drill restored
echo 'synthetic original' > ${key}
sha256sum ${key} > original.sha256
tar -cf objects.tar private
pg_dump -Fc -f fixture.dump fixture
sha256sum fixture.dump objects.tar > archives.sha256
sha256sum -c archives.sha256
createdb recovered
pg_restore --exit-on-error --no-owner --no-acl --single-transaction -d recovered fixture.dump
tar -xf objects.tar -C restored
cd restored
sha256sum -c ../original.sha256
match=$(psql -XAt -v ON_ERROR_STOP=1 -d recovered <<'GO2GST_VERIFY'
SELECT count(*) FROM "Transaction" t JOIN "User" u ON u.id=t."userId"
WHERE t.id='bill' AND u.id='drill' AND t."grandTotal"=420.25 AND t."imageUrl"='${key}';
GO2GST_VERIFY
)
[[ "$match" == 1 ]] || { echo "Restored bill mismatch" >&2; exit 1; }
echo "Verified synthetic PostgreSQL restore and matching private file."
`;

// Pin the local engine rather than inheriting a remote Docker context.
const host = process.platform === "win32" ? "npipe:////./pipe/docker_engine" : "unix:///var/run/docker.sock";
const result = spawnSync("docker", [
  "--host", host, "run", "--pull=never", "--rm", "-i", "--network=none",
  "--user=postgres", "--tmpfs=/drill:rw,nosuid,nodev,noexec,mode=1777,size=512m",
  "--entrypoint=bash", "postgres:16", "-s",
], {
  env: { ...process.env, DOCKER_CONTEXT: "", DOCKER_HOST: "" },
  input: drill.replaceAll("\r\n", "\n"),
  stdio: ["pipe", "inherit", "inherit"],
});
if (result.error) console.error("Could not run local Docker. See docs/operations.md.");
process.exitCode = result.status ?? 1;
