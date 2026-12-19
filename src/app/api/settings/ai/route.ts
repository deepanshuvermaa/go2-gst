import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getBillingSummary } from "@/lib/entitlements";
import { approvedProviders, isAIProcessingEnabled, sharedProviders } from "@/lib/ai-provider";
import { encryptKey, keyStorageReady } from "@/lib/ai-keys";
import { isProvider, type AiSettings } from "@/lib/ai-catalog";
import { enforceLimit } from "@/lib/rate-limit";
import { readLimitedBody } from "@/lib/uploads";

const headers = { "Cache-Control": "private, no-store" };
const problem = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

async function settings(userId: string) {
  const [personal, billing] = await Promise.all([
    db.aiCredential.findUnique({ where: { userId }, select: { provider: true, allowFallback: true } }),
    getBillingSummary(userId),
  ]);
  return NextResponse.json<AiSettings>({
    provider: isProvider(personal?.provider) ? personal.provider : null,
    allowFallback: personal?.allowFallback ?? true,
    available: approvedProviders(),
    shared: sharedProviders(),
    enabled: isAIProcessingEnabled(),
    storageReady: keyStorageReady(),
    used: billing.aiRequestsUsed,
    limit: billing.aiRequestLimit,
  }, { headers });
}

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  return settings(auth.user.id);
}

export async function PUT(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const userId = auth.user.id;
  const limited = await enforceLimit("personal-ai", userId, 10);
  if (limited) return limited;
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return problem("Expected JSON.", 415);
  let body;
  try {
    body = JSON.parse((await readLimitedBody(request, 4096)).toString("utf8"));
  } catch {
    return problem("Check the key and try again.", 400);
  }
  const { provider, allowFallback, key } = body ?? {};
  if (!isProvider(provider) || typeof allowFallback !== "boolean") return problem("Select an AI provider and fallback preference.", 400);
  if (key === undefined) {
    const result = await db.aiCredential.updateMany({ where: { userId, provider }, data: { allowFallback } });
    if (!result.count) return problem("Save your personal key first.", 409);
  } else {
    if (!approvedProviders().includes(provider)) return problem("That provider is not enabled.", 400);
    if (!keyStorageReady()) return problem("Personal key storage is not configured yet.", 503);
    if (typeof key !== "string" || !/^[A-Za-z0-9._-]{16,512}$/.test(key.trim())) {
      return problem("Paste one API key, without quotes or spaces.", 400);
    }
    const secret = key.trim();
    const prefixes = { groq: "gsk_", gemini: "AIza", nvidia: "nvapi-", openrouter: "sk-or-", cerebras: "csk-" };
    if (Object.entries(prefixes).some(([name, prefix]) => name !== provider && secret.startsWith(prefix))) {
      return problem("This key looks like it belongs to a different provider. Check your selection.", 400);
    }
    const data = { provider, allowFallback, encryptedKey: encryptKey(userId, provider, secret) };
    await db.aiCredential.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  }
  return settings(userId);
}

export async function DELETE() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  await db.aiCredential.deleteMany({ where: { userId: auth.user.id } });
  return settings(auth.user.id);
}
