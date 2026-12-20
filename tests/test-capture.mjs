import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import sharp from "sharp";
import { db } from "../src/lib/db.ts";
import { captureInvoice } from "../src/lib/capture-invoice.ts";
import { getBillingSummary } from "../src/lib/entitlements.ts";
import { inspectGstr1 } from "../src/lib/return-drafts.ts";
import { completeForAccount, TEXT_MODEL, VISION_MODEL } from "../src/lib/ai-provider.ts";
import { encryptKey, decryptKey } from "../src/lib/ai-keys.ts";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/go2gst_test" || process.env.NODE_ENV === "production") {
  throw new Error("Run only on the disposable localhost go2gst_test database.");
}

test("synthetic scan → saved sale → GSTR-1; rejected and duplicate scans leave capture quota intact", async (t) => {
  process.env.GROQ_API_KEY = "synthetic-test-only";
  delete process.env.GROQ_API_KEYS;
  process.env.AI_PROVIDERS = "groq";
  process.env.AI_SHARED_MONTHLY_LIMIT = "50";
  process.env.AI_PROCESSING_ENABLED = "true";
  process.env.FIREBASE_STORAGE_BUCKET = "";
  const replies = [];
  const requests = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer synthetic-test-only");
    if (!replies.length) return new Response(null, { status: 503 });
    return Response.json({ choices: [{ message: { content: JSON.stringify(replies.shift()) } }] });
  });
  const png = await sharp({ create: { width: 120, height: 80, channels: 3, background: "white" } }).png().toBuffer();
  const phone = "+1" + BigInt("0x" + randomUUID().slice(0, 8)).toString().padStart(10, "0");
  const seller = "27AABCU9603R1ZN";
  const buyer = "29AABCU9603R1ZJ";
  const user = await db.user.create({ data: { phone } });
  t.after(async () => {
    await db.transaction.deleteMany({ where: { userId: user.id } });
    await db.storedDocument.deleteMany({ where: { userId: user.id } });
    await db.usageCounter.deleteMany({ where: { userId: user.id } });
    await db.organization.deleteMany({ where: { ownerId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    await db.$disconnect();
  });
  const org = await db.organization.create({ data: { ownerId: user.id, name: "Demo seller", gstin: seller, stateCode: "27" } });
  const capture = () => captureInvoice({ id: user.id, organizationId: org.id }, png);
  const classification = { document_type: "tax_invoice", language: "en", confidence: 1 };
  const invoice = {
    invoice_number: "TEST-014", invoice_date: "18/11/2026",
    seller: { gstin: seller, name: org.name, state_code: "27" },
    buyer: { gstin: buyer, name: "Demo buyer", state_code: "29" },
    line_items: [{ description: "Notebooks", quantity: 1, hsn_code: "4820", taxable_value: 1000, gst_rate_percent: 18, igst_amount: 180, line_total: 1180 }],
    totals: { subtotal: 1000, total_igst: 180, total_tax: 180, grand_total: 1180 },
  };
  await assert.rejects(capture(), /AI provider is unavailable/);
  assert.equal(requests.mock.callCount(), 1);
  replies.push({ ...classification, document_type: "bank_statement" });
  await assert.rejects(capture(), { status: 400 });
  assert.equal(requests.mock.callCount(), 2);
  replies.push({ ...classification, ...invoice, invoice_date: "31/02/2026" });
  await assert.rejects(capture(), { status: 422 });
  assert.equal((await getBillingSummary(user.id)).captureUsed, 0);
  replies.push({ ...classification, ...invoice });
  const saved = await capture();
  assert.equal(saved.transaction.transactionDirection, "INCOME");
  assert.equal(saved.transaction.itcEligible, false);
  assert.equal(saved.transaction.invoiceDate.toISOString(), "2026-11-18T00:00:00.000Z");
  assert.equal(await db.storedDocument.count({ where: { userId: user.id } }), 1);
  replies.push({ ...classification, ...invoice });
  await assert.rejects(capture(), { status: 409 });
  assert.equal((await getBillingSummary(user.id)).captureUsed, 1);
  const month = { gte: new Date("2026-11-01"), lt: new Date("2026-12-01") };
  const draft = await db.$transaction((tx) => inspectGstr1(tx, user.id, month, seller, "112026"));
  assert.deepEqual(draft.issues, []);
  assert.equal(draft.saleCount, 1);
  assert.equal(draft.json.b2b[0].ctin, buyer);
  assert.equal(draft.json.b2b[0].inv[0].pos, "29");
  assert.equal(draft.json.b2b[0].inv[0].itms[0].itm_det.iamt, 180);
});

test("personal first, opt-in fallback, shared budget enforced before concurrent outbound calls", async (t) => {
  process.env.AI_KEY_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.AI_PROCESSING_ENABLED = "true";
  process.env.AI_PROVIDERS = "groq,gemini,cerebras";
  process.env.AI_SHARED_MONTHLY_LIMIT = "2";
  process.env.GROQ_API_KEY = "synthetic-shared";
  for (const name of ["GROQ_API_KEYS", "GEMINI_API_KEY", "GEMINI_API_KEYS", "CEREBRAS_API_KEY", "CEREBRAS_API_KEYS"]) delete process.env[name];
  const actor = () => db.user.create({ data: { phone: "+1" + BigInt("0x" + randomUUID().slice(0, 8)).toString().padStart(10, "0") } });
  const [owner, other] = await Promise.all([actor(), actor()]);
  t.after(async () => {
    await db.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
    await db.$disconnect();
  });
  const userId = owner.id;
  const encryptedKey = encryptKey(userId, "gemini", "personal-test");
  assert.equal(decryptKey(other.id, "gemini", encryptedKey), null);
  assert.equal(decryptKey(userId, "groq", encryptedKey), null);
  await db.aiCredential.create({ data: { userId, provider: "gemini", encryptedKey, allowFallback: false } });
  const calls = [];
  let outage = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([new URL(url).hostname, options.headers.Authorization]);
    if (outage && url.includes("googleapis")) return new Response(null, { status: 503 });
    return Response.json({ choices: [{ message: { content: "ok" } }] });
  });
  const ask = (id, model = TEXT_MODEL) => completeForAccount(id, { model, temperature: 0, messages: [{ role: "user", content: "Test" }], maxTokens: 10 });
  assert.equal(await ask(userId), "ok");
  assert.deepEqual(calls[0], ["generativelanguage.googleapis.com", "Bearer personal-test"]);
  outage = true;
  await assert.rejects(ask(userId), /unavailable/);
  assert.equal(calls.length, 2);
  assert.equal((await getBillingSummary(userId)).aiRequestsUsed, 0);
  await db.aiCredential.update({ where: { userId }, data: { allowFallback: true } });
  assert.equal(await ask(userId), "ok");
  assert.deepEqual(calls.at(-1), ["api.groq.com", "Bearer synthetic-shared"]);
  assert.equal((await getBillingSummary(userId)).aiRequestsUsed, 1);
  const attempts = await Promise.allSettled([ask(userId), ask(userId)]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(attempts.find((r) => r.status === "rejected").reason.resource, "AI_REQUEST");
  assert.equal(calls.filter(([host]) => host === "api.groq.com").length, 2);
  assert.equal((await getBillingSummary(other.id)).aiRequestsUsed, 0);
  assert.equal(await ask(other.id), "ok");
  assert.deepEqual(calls.at(-1), ["api.groq.com", "Bearer synthetic-shared"]);
  outage = false;
  assert.equal(await ask(userId), "ok");
  assert.equal((await getBillingSummary(userId)).aiRequestsUsed, 2);
  await db.aiCredential.update({ where: { userId }, data: { provider: "cerebras", encryptedKey: encryptKey(userId, "cerebras", "text-only"), allowFallback: false } });
  const count = calls.length;
  await assert.rejects(ask(userId, VISION_MODEL), /unavailable/);
  assert.equal(calls.length, count);
});
