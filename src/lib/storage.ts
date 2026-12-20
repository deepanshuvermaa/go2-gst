import { randomUUID } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { db } from "./db";
import { getAdminApp } from "./firebase-admin";

export function documentPrefix(userId: string, organizationId: string | null) {
  return `private/${organizationId ? `orgs/${organizationId}` : "personal"}/users/${userId}/`;
}

let lastBucketCheck: { name: string; until: number } | undefined;

export async function privateDocumentBucket() {
  const name = process.env.FIREBASE_STORAGE_BUCKET;
  if (!name) throw new Error("Document storage is not configured");
  const bucket = getStorage(getAdminApp()).bucket(name);
  if (lastBucketCheck?.name === name && lastBucketCheck.until > Date.now()) return bucket;

  const [metadata] = await bucket.getMetadata();
  if (metadata.iamConfiguration?.publicAccessPrevention !== "enforced" ||
      metadata.iamConfiguration.uniformBucketLevelAccess?.enabled !== true) {
    throw new Error("Document bucket requires public access prevention and uniform bucket-level access");
  }
  lastBucketCheck = { name, until: Date.now() + 300_000 };
  return bucket;
}

export function isDocumentPath(path: string, userId: string, organizationId: string | null) {
  const prefix = documentPrefix(userId, organizationId);
  return path.startsWith(prefix) && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(path.slice(prefix.length));
}

export async function uploadDocument(buffer: Buffer, contentType: string, userId: string, organizationId: string | null) {
  const path = `${documentPrefix(userId, organizationId)}${randomUUID()}`;
  if (process.env.FIREBASE_STORAGE_BUCKET) {
    const bucket = await privateDocumentBucket();
    await bucket.file(path).save(buffer, {
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: {
        contentType,
        cacheControl: "private, no-store",
        contentDisposition: "attachment",
      },
    });
    return path;
  }
  await db.storedDocument.create({
    data: { path, userId, organizationId, contentType, bytes: Uint8Array.from(buffer) },
  });
  return path;
}

export async function deleteDocument(path: string) {
  const removed = await db.storedDocument.deleteMany({ where: { path } });
  if (process.env.FIREBASE_STORAGE_BUCKET) {
    const bucket = await privateDocumentBucket();
    await bucket.file(path).delete({ ignoreNotFound: true });
    return;
  }
  if (!removed.count) throw new Error("Document storage is unavailable");
}

export async function openDocument(path: string, userId: string, organizationId: string | null) {
  if (!isDocumentPath(path, userId, organizationId)) return null;
  const stored = await db.storedDocument.findUnique({ where: { path } });
  if (stored?.userId === userId) {
    return { kind: "bytes" as const, bytes: Buffer.from(stored.bytes), contentType: stored.contentType };
  }
  if (!process.env.FIREBASE_STORAGE_BUCKET) return null;
  const bucket = await privateDocumentBucket();
  const [url] = await bucket.file(path).getSignedUrl({
    version: "v4",
    action: "read",
    expires: Date.now() + 60_000,
    responseDisposition: "attachment",
  });
  return { kind: "url" as const, url };
}
