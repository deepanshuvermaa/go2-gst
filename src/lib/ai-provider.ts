import { consumeUsage } from "./entitlements";
import { db } from "./db";
import { aiCatalog, isProvider, type Provider } from "./ai-catalog";
import { decryptKey } from "./ai-keys";

type Message = { role: "system" | "user" | "assistant"; content: string | object[] };

interface Completion {
  model: "vision" | "text";
  messages: Message[];
  temperature: number;
  maxTokens: number;
  json?: boolean;
}

interface AIProvider {
  complete(request: Completion): Promise<string>;
}

export class AIUnavailableError extends Error {}

export const VISION_MODEL = "vision";
export const TEXT_MODEL = "text";
const endpoints: Record<Provider, { url: string; text: string; vision?: string }> = {
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    text: "openai/gpt-oss-120b", vision: "qwen/qwen3.8-27b",
  },
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    text: "gemini-3.1-flash-lite", vision: "gemini-3.1-flash-lite",
  },
  nvidia: {
    url: "https://integrate.api.nvidia.com/v1/chat/completions",
    text: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", vision: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  },
  openrouter: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    text: "openrouter/free", vision: "openrouter/free",
  },
  cerebras: { url: "https://api.cerebras.ai/v1/chat/completions", text: "gpt-oss-120b" },
};

export function approvedProviders() {
  const names = (process.env.AI_PROVIDERS ?? "groq").split(",").map((name) => name.trim().toLowerCase());
  return [...new Set(names.filter(isProvider))];
}

function serverKeys(provider: Provider) {
  const prefix = provider.toUpperCase();
  const single = process.env[`${prefix}_API_KEY`]?.trim();
  const multiple = process.env[`${prefix}_API_KEYS`]?.trim();
  if (single && multiple) return [];
  const keys = multiple ? multiple.split(",").map((key) => key.trim()) : single ? [single] : [];
  return keys.every((key) => /^[^\s,]+$/.test(key)) ? [...new Set(keys)] : [];
}

export function sharedProviders() {
  return approvedProviders().filter((provider) => serverKeys(provider).length > 0);
}

export function isAIProcessingEnabled() {
  return process.env.AI_PROCESSING_ENABLED === "true" && approvedProviders().length > 0;
}

// Rotate within the same approved account, never retry a rejected call with another key.
const positions = new Map<Provider, number>();
function nextKey(provider: Provider) {
  const keys = serverKeys(provider);
  if (!keys.length) throw new AIUnavailableError("AI processing is unavailable");
  const index = (positions.get(provider) ?? 0) % keys.length;
  positions.set(provider, index + 1);
  return keys[index];
}

class TemporaryFailure extends AIUnavailableError {}
const unavailable = "AI provider is unavailable";

async function send(provider: Provider, key: string, request: Completion, deadline: number) {
  const { messages, temperature, maxTokens, json } = request;
  const endpoint = endpoints[provider];
  const model = process.env[`${provider.toUpperCase()}_${request.model.toUpperCase()}_MODEL`]?.trim() || endpoint[request.model];
  const remaining = deadline - Date.now();
  if (!model || remaining <= 0) throw new AIUnavailableError(unavailable);
  const body = {
    model, messages, temperature,
    ...(provider === "groq" || provider === "cerebras" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
    reasoning_effort: provider === "groq" && model === "qwen/qwen3.8-27b" ? "none" : undefined,
    chat_template_kwargs: provider === "nvidia" ? { enable_thinking: false } : undefined,
    response_format: json && provider !== "nvidia" ? { type: "json_object" } : undefined,
    provider: provider === "openrouter" ? { data_collection: "deny", require_parameters: true } : undefined,
  };
  let response: Response;
  try {
    response = await fetch(endpoint.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body), redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(Math.min(20_000, remaining)),
    });
  } catch {
    throw new TemporaryFailure(unavailable);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status >= 500 || response.status === 408) throw new TemporaryFailure(unavailable);
    throw new AIUnavailableError(unavailable);
  }
  const data = await response.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new AIUnavailableError("AI provider returned no result");
  return content;
}

async function sharedCompletion(request: Completion, deadline: number, userId?: string) {
  for (const provider of sharedProviders()) {
    if (request.model === "vision" && !aiCatalog[provider].vision) continue;
    if (Date.now() >= deadline) break;
    // Reserve before each outbound server call, including any allowed failover.
    if (userId) await consumeUsage(userId, "AI_REQUEST");
    try {
      return await send(provider, nextKey(provider), request, deadline);
    } catch (error) {
      if (!(error instanceof TemporaryFailure)) throw error;
    }
  }
  throw new AIUnavailableError(unavailable);
}

// Only for the explicit synthetic CLI test. Product requests must carry an account.
export const aiProvider: AIProvider = {
  async complete(request) {
    if (!isAIProcessingEnabled()) throw new AIUnavailableError(unavailable);
    return sharedCompletion(request, Date.now() + 30_000);
  },
};

export async function completeForAccount(userId: string, request: Completion) {
  if (!isAIProcessingEnabled()) throw new AIUnavailableError("AI processing is unavailable");
  const deadline = Date.now() + 30_000;
  const personal = await db.aiCredential.findUnique({ where: { userId } });
  if (personal) {
    const { provider, allowFallback } = personal;
    if (isProvider(provider) && approvedProviders().includes(provider) &&
        (request.model === "text" || aiCatalog[provider].vision)) {
      const key = decryptKey(userId, provider, personal.encryptedKey);
      if (key) {
        try {
          return await send(provider, key, request, deadline);
        } catch (error) {
          if (!(error instanceof TemporaryFailure) || !allowFallback) throw error;
        }
      }
    }
    if (!allowFallback) throw new AIUnavailableError("Personal AI is unavailable");
  }
  return sharedCompletion(request, deadline, userId);
}
