import assert from "node:assert/strict";
import { test } from "node:test";
import { isOnTopic, retrieve, systemPrompt, OFF_TOPIC_REPLY } from "../src/lib/tax-assistant.ts";

test("tax and Go2GST questions are in scope", () => {
  for (const q of ["Can I claim ITC on a car?", "When is GSTR-3B due?", "Which regime is better under 115BAC?", "How do I upload my 2B?", "section 44ADA limit"]) {
    assert.ok(isOnTopic(q, []), q);
  }
});

test("unrelated questions are refused", () => {
  for (const q of ["Write me a poem about the sea", "Who won the cricket world cup?", "Give me a pasta recipe", "What is the capital of France?", "best phone under 20000"]) {
    assert.equal(isOnTopic(q, []), false, q);
  }
});

test("short follow-ups inherit the topic of the conversation", () => {
  const history = [{ role: "user", content: "Is GST credit allowed on office rent?" }, { role: "assistant", content: "Yes, if..." }];
  assert.ok(isOnTopic("and for a warehouse?", history));
  assert.equal(isOnTopic("and for a warehouse?", []), false);
});

test("retrieval ranks the specific rule first", () => {
  assert.match(retrieve("is credit blocked on food and catering 17(5)")[0].entry.title, /block/i);
  assert.match(retrieve("reverse charge on legal services from an advocate")[0].entry.title, /reverse charge/i);
});

test("the system prompt carries the refusal text and numbered sources", () => {
  const sources = retrieve("GSTR-3B due date").map(({ entry }) => entry);
  const prompt = systemPrompt(sources, "Bills recorded: 0.", "Asha");
  assert.ok(prompt.includes(OFF_TOPIC_REPLY));
  assert.ok(prompt.includes(`[1] ${sources[0].title}`));
});
