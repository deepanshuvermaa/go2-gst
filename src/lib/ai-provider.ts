import { consumeUsage } from "./entitlements";

type Message = { role: "system" | "user" | "assistant"; content: string | object[] };

interface Completion {
  model: string;
  messages: Message[];
  temperature: number;
  maxTokens: number;
  json?: boolean;
}

interface AIProvider {
  complete(request: Completion): Promise<string>;
}

export class AIUnavailableError extends Error {}

export function isAIProcessingEnabled() {
  return process.env.AI_PROCESSING_ENABLED === "true" && !!process.env.GROQ_API_KEY?.trim();
}

const groq: AIProvider = {
  async complete({ model, messages, temperature, maxTokens, json }) {
    const key = process.env.GROQ_API_KEY?.trim();
    if (!key || !isAIProcessingEnabled()) throw new AIUnavailableError("AI processing is unavailable");
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model, messages, temperature, max_completion_tokens: maxTokens,
        reasoning_effort: model === "qwen/qwen3.8-27b" ? "none" : undefined,
        response_format: json ? { type: "json_object" } : undefined,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    }).catch(() => { throw new AIUnavailableError("AI provider is unavailable"); });
    if (!response.ok) throw new AIUnavailableError("AI provider is unavailable");
    const data = await response.json().catch(() => null);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content) throw new AIUnavailableError("AI provider returned no result");
    return content;
  },
};

export const aiProvider: AIProvider = groq;

export async function completeForAccount(userId: string, request: Completion) {
  if (!isAIProcessingEnabled()) throw new AIUnavailableError("AI processing is unavailable");
  const result = await aiProvider.complete(request);
  await consumeUsage(userId, "AI_REQUEST");
  return result;
}

export const VISION_MODEL = process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";
export const TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";
