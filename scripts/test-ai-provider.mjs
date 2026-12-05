import assert from "node:assert/strict";
import { test } from "node:test";
import { aiProvider, AIUnavailableError, VISION_MODEL } from "../src/lib/ai-provider.ts";

test("AI processing is opt-in and provider failures can fall back locally", async (context) => {
  const request = {
    model: VISION_MODEL,
    messages: [{ role: "user", content: "Synthetic invoice" }],
    temperature: 0.1,
    maxTokens: 40,
    json: true,
  };
  const fetch = context.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  const previous = { GROQ_API_KEY: process.env.GROQ_API_KEY, AI_PROCESSING_ENABLED: process.env.AI_PROCESSING_ENABLED };
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.GROQ_API_KEY = "synthetic-key";
  process.env.AI_PROCESSING_ENABLED = "false";
  await assert.rejects(aiProvider.complete(request), AIUnavailableError);
  assert.equal(fetch.mock.callCount(), 0);

  process.env.AI_PROCESSING_ENABLED = "true";
  await assert.rejects(aiProvider.complete(request), AIUnavailableError);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(options.headers.Authorization, "Bearer synthetic-key");
  const body = JSON.parse(options.body);
  assert.deepEqual(body.response_format, { type: "json_object" });
  assert.equal(body.max_completion_tokens, 40);
});
