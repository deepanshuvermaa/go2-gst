import "dotenv/config";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { db } from "../src/lib/db";
import { getAdminApp } from "../src/lib/firebase-admin";
import { documentPrefix, privateDocumentBucket } from "../src/lib/storage";

async function main() {
  const legacyName = process.env.FIREBASE_LEGACY_STORAGE_BUCKET;
  if (!legacyName) throw new Error("Set FIREBASE_LEGACY_STORAGE_BUCKET");
  const prefix = `https://storage.googleapis.com/${legacyName}/uploads/`;
  const where = { imageUrl: { startsWith: prefix } };
  const pending = await db.transaction.count({ where });
  const unmatched = await db.transaction.count({ where: { imageUrl: { startsWith: "https://" }, NOT: where } });
  if (process.argv[2] !== "--apply") {
    console.log(JSON.stringify({ pending, unmatched, applied: false }));
    return;
  }

  const destination = await privateDocumentBucket();
  const legacy = getStorage(getAdminApp()).bucket(legacyName);
  const [legacyMetadata] = await legacy.getMetadata();
  if (legacyMetadata.iamConfiguration?.publicAccessPrevention !== "enforced") {
    throw new Error("Enforce public access prevention on the legacy bucket before migrating");
  }
  let cursor: string | undefined;
  let migrated = 0;
  let failed = 0;
  while (true) {
    const batch = await db.transaction.findMany({
      where: { ...where, id: cursor ? { gt: cursor } : undefined },
      orderBy: { id: "asc" },
      take: 50,
      select: { id: true, imageUrl: true, organizationId: true, userId: true },
    });
    if (!batch.length) break;
    cursor = batch.at(-1)!.id;
    for (const row of batch) {
      try {
        const original = legacy.file("uploads/" + row.imageUrl!.slice(prefix.length));
        const [metadata] = await original.getMetadata();
        if (!metadata.generation || !metadata.crc32c) throw new Error("Missing source checksum");
        const content = legacy.file(original.name, { generation: metadata.generation });
        const hash = createHash("sha256").update(row.id).digest("hex");
        const uuid = [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-");
        const path = documentPrefix(row.userId, row.organizationId) + uuid;
        const target = destination.file(path);
        try {
          await pipeline(content.createReadStream(), target.createWriteStream({
            preconditionOpts: { ifGenerationMatch: 0 },
            metadata: { contentType: "application/octet-stream", contentDisposition: "attachment", cacheControl: "private, no-store" },
          }));
        } catch (error) {
          // A prior run may have completed the copy before writing the DB reference.
          if ((error as { code?: number }).code !== 412) throw error;
        }
        const [copied] = await target.getMetadata();
        if (copied.crc32c !== metadata.crc32c || copied.size !== metadata.size) throw new Error("Copy integrity check failed");
        const { count } = await db.transaction.updateMany({
          where: { id: row.id, userId: row.userId, imageUrl: row.imageUrl },
          data: { imageUrl: path },
        });
        migrated += count;
      } catch {
        failed++;
      }
    }
  }
  console.log(JSON.stringify({ pending, unmatched, migrated, failed, applied: true }));
  if (failed || unmatched) process.exitCode = 1;
}

void main()
  .catch(() => { console.error(JSON.stringify({ event: "legacy_document_migration_failed" })); process.exitCode = 1; })
  .finally(() => db.$disconnect());
