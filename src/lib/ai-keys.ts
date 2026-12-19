import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Provider } from "./ai-catalog";

function masterKey() {
  const encoded = process.env.AI_KEY_ENCRYPTION_KEY?.trim();
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) return null;
  const bytes = Buffer.from(encoded, "base64");
  return bytes.length === 32 && bytes.toString("base64") === encoded ? bytes : null;
}

export function keyStorageReady() {
  return !!masterKey();
}

export function encryptKey(userId: string, provider: Provider, secret: string) {
  const master = masterKey();
  if (!master) throw new Error("Key storage unavailable");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  cipher.setAAD(Buffer.from(JSON.stringify([userId, provider])));
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), ciphertext]));
}

export function decryptKey(userId: string, provider: Provider, value: Uint8Array) {
  const master = masterKey();
  if (!master) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", master, value.subarray(0, 12));
    decipher.setAAD(Buffer.from(JSON.stringify([userId, provider])));
    decipher.setAuthTag(value.subarray(12, 28));
    return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
