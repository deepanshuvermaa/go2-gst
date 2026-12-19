import assert from "node:assert/strict";
import { test } from "node:test";
import { aiProvider, AIUnavailableError, TEXT_MODEL, VISION_MODEL } from "../src/lib/ai-provider.ts";

process.env.AI_PROVIDERS = "groq";
delete process.env.GROQ_API_KEYS;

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

test("server keys rotate per provider, never as a retry after rejection or rate limiting", async (t) => {
  process.env.AI_PROCESSING_ENABLED = "true";
  const request = { model: TEXT_MODEL, messages: [{ role: "user", content: "Test" }], temperature: 0.2, maxTokens: 40 };
  let status = 200;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ host: new URL(url).hostname, credential: options.headers.Authorization, body: JSON.parse(options.body), redirect: options.redirect });
    return status === 200 ? Response.json({ choices: [{ message: { content: "worked" } }] }) : new Response(null, { status });
  });
  for (const [provider, host] of Object.entries({
    groq: "api.groq.com", gemini: "generativelanguage.googleapis.com", nvidia: "integrate.api.nvidia.com",
    openrouter: "openrouter.ai", cerebras: "api.cerebras.ai",
  })) {
    process.env.AI_PROVIDERS = provider;
    const prefix = provider.toUpperCase();
    delete process.env[`${prefix}_API_KEY`];
    process.env[`${prefix}_API_KEYS`] = "test-one,test-two,test-one";
    calls.length = 0;
    status = 200;
    for (let i = 0; i < 3; i++) assert.equal(await aiProvider.complete(request), "worked");
    // A previous request may already have advanced this provider's process-local cursor.
    assert.deepEqual(calls.slice(0, 2).map((c) => c.credential).sort(), ["Bearer test-one", "Bearer test-two"]);
    assert.equal(calls[0].credential, calls[2].credential);
    assert.ok(calls.every((c) => c.host === host && c.redirect === "error" && !!c.body.model));
    if (provider === "openrouter") assert.equal(calls[0].body.provider.data_collection, "deny");
    for (status of [401, 403, 429]) {
      const count = calls.length;
      await assert.rejects(aiProvider.complete(request), AIUnavailableError);
      assert.equal(calls.length, count + 1);
    }
  }
  process.env.AI_PROVIDERS = "cerebras,nvidia";
  status = 200;
  assert.equal(await aiProvider.complete({ ...request, model: VISION_MODEL }), "worked");
  assert.equal(calls.at(-1).host, "integrate.api.nvidia.com");
  calls.length = 0;
  status = 503;
  await assert.rejects(aiProvider.complete(request), AIUnavailableError);
  assert.deepEqual(calls.map((c) => c.host), ["api.cerebras.ai", "integrate.api.nvidia.com"]);
});
