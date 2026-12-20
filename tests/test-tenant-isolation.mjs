import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash, createHmac, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
if (!["127.0.0.1", "localhost"].includes(databaseUrl.hostname) || databaseUrl.pathname !== "/go2gst_test") {
  throw new Error("Use an isolated localhost database named go2gst_test");
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl.href }) });
const ay = "2026-27";
const acceptedTerms = (await readFile("src/lib/legal.ts", "utf8")).match(/LEGAL_VERSION = "([^"]+)"/)[1];
const month = 3;
const year = 2026;
const invoiceDate = new Date("2026-03-31T14:00:00.000Z");
const period = { month, year };
const prefix = randomUUID().replaceAll("-", "").slice(0, 12);
const privateMarker = `Private-${prefix}`;
const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
// Cold route loads and emulator startup take longer on Windows hosts.
const localTimeout = (ms) => process.platform === "win32" ? ms * 3 : ms;
if (authEmulator && !/^127\.0\.0\.1:\d{1,5}$/.test(authEmulator)) throw new Error("Use a local Firebase Auth emulator");
const demoProject = "demo-go2gst";
let server;
let paymentServer;
let emulatorCredentials = {};
let checkoutRequests = 0;
const cancellationRequests = [];
const paymentSecret = "synthetic-billing-secret";
const razorpayPlan = "plan_LocalMonthly";
let base;
let primary, other, accountant, transaction, rule;

async function actor({ role = "CLIENT", gstin, label }) {
  const phone = "+1" + BigInt("0x" + randomUUID().slice(0, 8)).toString().padStart(10, "0");
  const token = randomUUID();
  const user = await db.user.create({
    data: { phone, role, name: label, sessions: {
      create: { token: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 600_000) },
    } },
  });
  // All users in these tests get independent organizations. Legacy associations
  // are set separately to verify that they cannot grant access.
  const organization = await db.organization.create({ data: { ownerId: user.id, name: label, gstin } });
  return { ...user, token, organization };
}

async function request(method, route, actor, { json, body, headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  if (actor?.token) requestHeaders.set("Cookie", `session=${actor.token}`);
  if (json !== undefined) requestHeaders.set("Content-Type", "application/json");
  return fetch(`${base}/api/${route}`, {
    method, headers: requestHeaders, redirect: "manual",
    body: json === undefined ? body : JSON.stringify(json),
    signal: AbortSignal.timeout(localTimeout(10_000)),
  });
}

async function expectStatus(response, status) {
  const text = await response.text();
  assert.equal(response.status, status, `${response.url} returned ${response.status}: ${text.slice(0, 400)}`);
  return text;
}

async function json(method, route, actor, data, status = 200) {
  return JSON.parse(await expectStatus(await request(method, route, actor, { json: data }), status));
}

before(async () => {
  paymentServer = createHttpServer(async (req, res) => {
    if (req.headers.authorization !== "Basic " + Buffer.from("rzp_test_local:synthetic-key").toString("base64")) {
      res.writeHead(401).end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && req.url === `/v1/plans/${razorpayPlan}`) {
      res.end(JSON.stringify({ id: razorpayPlan, period: "monthly", interval: 1, item: { amount: 49900, currency: "INR" } }));
    } else if (req.method === "GET" && req.url === `/v1/payments/pay_${prefix}/refunds`) {
      res.end(JSON.stringify({ count: 1, items: [
        { payment_id: `pay_${prefix}`, amount: 7000, currency: "INR", status: "processed", notes: { private: true } },
      ] }));
    } else if (req.method === "POST" && req.url === "/v1/subscriptions") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const input = JSON.parse(Buffer.concat(chunks));
      if (input.plan_id !== razorpayPlan || input.total_count !== 12 || input.customer_notify !== true || !input.notes?.go2gst_checkout || !input.expire_by) {
        res.writeHead(422).end();
        return;
      }
      const id = `sub_Local${prefix}${++checkoutRequests}`;
      res.end(JSON.stringify({ id, plan_id: razorpayPlan, short_url: `https://rzp.io/i/${id}` }));
    } else if (req.method === "POST" && /^\/v1\/subscriptions\/sub_[a-zA-Z0-9]+\/cancel$/.test(req.url)) {
      const id = req.url.split("/")[3];
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      cancellationRequests.push({ id, body: JSON.parse(Buffer.concat(chunks)) });
      if (id === `sub_Reject${prefix}`) return res.writeHead(400).end();
      res.end(JSON.stringify({
        id: id === `sub_Unknown${prefix}` ? "sub_Wrong" : id, plan_id: razorpayPlan, status: "active",
      }));
    } else res.writeHead(404).end();
  });
  await new Promise((resolve, reject) => paymentServer.once("error", reject).listen(0, "127.0.0.1", resolve));
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  base = `http://127.0.0.1:${port}`;
  let output = "";
  emulatorCredentials = authEmulator ? {
    FIREBASE_PROJECT_ID: demoProject,
    FIREBASE_CLIENT_EMAIL: `firebase-adminsdk@${demoProject}.iam.gserviceaccount.com`,
    FIREBASE_PRIVATE_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
  } : {};
  server = spawn(process.execPath, [".next/standalone/server.js"], {
    windowsHide: true,
    env: {
      ...process.env, ...emulatorCredentials, NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1",
      DISABLE_AUTH: "false", AI_PROCESSING_ENABLED: "false", CRON_SECRET: "", TELEGRAM_WEBHOOK_SECRET: "",
      AI_KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"), AI_PROVIDERS: "groq,gemini", AI_SHARED_MONTHLY_LIMIT: "220",
      RAZORPAY_ENABLE_CHECKOUT: "true", RAZORPAY_KEY_ID: "rzp_test_local", RAZORPAY_KEY_SECRET: "synthetic-key",
      RAZORPAY_PRO_MONTHLY_PLAN_ID: razorpayPlan, RAZORPAY_WEBHOOK_SECRET: paymentSecret,
      RAZORPAY_LOCAL_API_PORT: String(paymentServer.address().port),
      GO2GST_GST_ISSUER: JSON.stringify({
        name: "Synthetic Issuer", address: "Demo Street, Mumbai", gstin: "27AAACR5055K1Z7", stateCode: "27", sac: "998314", taxRateBps: 1800,
      }),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => { output += chunk; });
  server.stderr.on("data", (chunk) => { output += chunk; });
  let ready = false;
  const startupDeadline = Date.now() + 60_000;
  while (Date.now() < startupDeadline && server.exitCode === null) {
    const response = await fetch(`${base}/api/ready`, { signal: AbortSignal.timeout(3_000) }).catch(() => null);
    ready = response?.ok ?? false;
    await response?.body?.cancel();
    if (ready) break;
    await delay(500);
  }
  assert.ok(ready, `Production server did not become ready: ${output}`);

  [primary, other, accountant] = await Promise.all([
    actor({ label: `Primary-${prefix}`, gstin: "27AAACR5055K1Z7" }),
    actor({ label: privateMarker, gstin: "29AAACR5055K1Z3" }),
    actor({ label: `Accountant-${prefix}`, role: "CA" }),
  ]);
  await db.user.update({ where: { id: other.id }, data: { organizationId: accountant.organization.id } });
  await db.transaction.create({ data: { userId: primary.id, invoiceDate, sellerName: primary.name, grandTotal: 110 } });
  transaction = await db.transaction.create({ data: {
    userId: other.id, organizationId: accountant.organization.id, invoiceDate, sellerName: privateMarker,
    sellerGstin: other.organization.gstin, invoiceNumber: privateMarker, grandTotal: 8400, subtotal: 8000, totalCgst: 400,
    imageUrl: "https://storage.googleapis.com/legacy/uploads/private.pdf",
  } });
  await db.transaction.create({ data: {
    userId: other.id, invoiceDate, sellerGstin: other.organization.gstin, transactionDirection: "INCOME", subtotal: 6300, grandTotal: 6300,
  } });
  await db.vendor.create({ data: { userId: other.id, gstin: other.organization.gstin, name: privateMarker } });
  await db.processedDocument.create({ data: {
    id: randomUUID(), userId: other.id, title: privateMarker, text: privateMarker, vendor: privateMarker,
    gstin: "", category: "office", documentType: "invoice", amount: 8400, date: "2026-03-31",
  } });
  rule = await db.correctionRule.create({ data: {
    orgId: other.organization.id, name: privateMarker, conditions: [], actions: [], createdBy: other.id,
  } });
  await db.iTRComputation.create({ data: {
    userId: other.id, assessmentYear: ay, financialYear: "2025-26", recommendedRegime: "new",
    oldRegimeResult: {}, newRegimeResult: {}, reconciledInput: { marker: privateMarker },
    itrJson: { marker: privateMarker }, worksheetHtml: `<p>${privateMarker}</p>`,
    deductionProofs: { create: { section: "80C", amount: 555, description: privateMarker } },
  } });
});

after(async () => {
  server?.kill();
  paymentServer?.close();
  await db.$disconnect();
});

const protectedRoutes = {
  "account/deletion": ["POST"], "account/export": ["GET"],
  "admin/users": ["GET", "POST", "PATCH"], "admin/activity": ["GET", "PATCH"], feedback: ["POST"], onboarding: ["GET"],
  audit: ["GET"], "auth/profile": ["GET", "PUT"], "bank-statement": ["POST"], "before-you-buy": ["POST"], billing: ["GET", "POST"],
  "billing/cancel": ["POST"], "billing/invoices/[id]": ["GET"], "billing/trial": ["POST"],
  ca: ["GET", "POST"], "ca-report": ["GET"], chat: ["POST"],
  "documents/[id]/download": ["GET"], "documents/process": ["POST"], "documents/search": ["GET"],
  eval: ["GET", "POST"], export: ["GET"], extract: ["POST"], financials: ["GET"],
  "gstin/[gstin]": ["GET"], gstr1: ["POST"], gstr3b: ["POST"], hsn: ["GET"], import: ["POST"],
  insights: ["GET"], "invoices/generate": ["POST"], itr: ["GET", "POST"], "leak-finder": ["GET"], notices: ["POST"],
  "itr/[ay]": ["GET", "PATCH", "DELETE"], "itr/deductions": ["GET", "POST"],
  "itr/export": ["GET"], "itr/reconcile": ["POST"], "reports/pl": ["GET"],
  rules: ["GET", "POST", "DELETE"], segregation: ["GET"], settings: ["GET", "POST", "PUT"],
  "settings/ai": ["GET", "PUT", "DELETE"],
  reconciliation: ["GET", "POST"],
  "reconciliation/follow-ups": ["GET", "POST"],
  "return-reviews": ["GET", "POST"],
  tally: ["POST"], transactions: ["GET", "POST"], "transactions/[id]": ["GET", "PATCH", "DELETE"], vendors: ["GET"],
};
const serviceRoutes = {
  "auth/session": ["POST"], "auth/logout": ["POST"], health: ["GET"], ready: ["GET"],
  "itr/reminders": ["GET"], telegram: ["POST"], "billing/webhook": ["POST"], experiment: ["POST"],
};

test("every API handler has an authentication test or a service test", async () => {
  const directory = new URL("../src/app/api/", import.meta.url);
  const files = (await readdir(directory, { recursive: true })).filter((file) => file.endsWith("route.ts"));
  const handlers = {};
  for (const file of files) {
    const code = await readFile(new URL(file.replaceAll("\\", "/"), directory), "utf8");
    const methods = Array.from(code.matchAll(/export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\(/g), (match) => match[1]).sort();
    handlers[file.replaceAll("\\", "/").replace(/\/route\.ts$/, "")] = methods;
  }
  const expected = Object.fromEntries(Object.entries({ ...protectedRoutes, ...serviceRoutes }).map(([route, methods]) => [route, [...methods].sort()]));
  assert.deepEqual(handlers, expected);
});

for (const [route, methods] of Object.entries(protectedRoutes)) {
  for (const method of methods) {
    test(`${method} /api/${route} checks the session at the route`, async () => {
      const url = route.replaceAll("[id]", "unknown").replace("[ay]", ay).replace("[gstin]", "27AAACR5055K1Z7");
      await expectStatus(await request(method, url), 401);
      await expectStatus(await request(method, url, { token: "invalid-session" }), 401);
    });
  }
}

test("service routes use their own credentials and health stays public", async () => {
  await expectStatus(await request("GET", "health"), 200);
  await expectStatus(await request("GET", "ready"), 200);
  await expectStatus(await request("POST", "auth/session", undefined, { json: {} }), 400);
  await expectStatus(await request("POST", "auth/logout", { token: "invalid-session" }), 200);
  await expectStatus(await request("GET", "itr/reminders?secret=ignored", primary), 403);
  await expectStatus(await request("POST", "telegram", primary, { json: {} }), 403);
  await expectStatus(await request("POST", "billing/webhook", primary, { json: {} }), 403);
  const login = await expectStatus(await fetch(`${base}/login`), 200);
  const tools = await expectStatus(await fetch(`${base}/tools`), 200);
  assert.ok(tools.includes("Income tax calculator"));
  const calculator = await expectStatus(await fetch(`${base}/tools/gst-number-check`), 200);
  assert.ok(calculator.includes("HSN/SAC finder"));
  const stylesheet = login.match(/href="(\/_next\/static\/[^"]+\.css)"/)?.[1];
  assert.ok(stylesheet, "Login includes a built stylesheet");
  await expectStatus(await fetch(`${base}${stylesheet}`), 200);
});

test("expired sessions, digests presented as bearer cookies and cross-origin writes fail", async () => {
  const token = randomUUID();
  const digest = createHash("sha256").update(token).digest("hex");
  await db.session.create({ data: { userId: primary.id, token: digest, expiresAt: new Date(0) } });
  for (const credential of [token, createHash("sha256").update(primary.token).digest("hex")]) {
    await expectStatus(await request("GET", "auth/profile", { token: credential }), 401);
  }
  await expectStatus(await request("PUT", "auth/profile", primary, {
    json: { name: "Changed" }, headers: { "Sec-Fetch-Site": "cross-site" },
  }), 403);
});

test("own accounts stay isolated across transaction views, reports and exports", async () => {
  for (const route of ["audit", "ca-report", "export", "export?format=json", "financials", "insights", "leak-finder", "segregation", "transactions", "vendors"]) {
    const response = await expectStatus(await request("GET", route, primary), 200);
    assert.ok(!response.includes(privateMarker), route);
    assert.ok(!response.includes(transaction.id), route);
    assert.ok(!response.includes("8400"), route);
  }
  const injected = { ...period, userId: other.id, gstin: other.organization.gstin };
  const gstr1 = await json("POST", "gstr1", primary, injected);
  assert.equal(gstr1.gstin, primary.organization.gstin);
  assert.ok(!JSON.stringify(gstr1).includes("6300"));
  const gstr3b = await json("POST", "gstr3b", primary, injected);
  assert.ok(!JSON.stringify(gstr3b).includes("6300"));
  const tally = await expectStatus(await request("POST", "tally", primary, { json: injected }), 200);
  assert.ok(tally.includes(primary.name));
  assert.ok(!tally.includes(privateMarker));
  const pl = await json("GET", `reports/pl?month=${month}&year=${year}&userId=${other.id}`, primary);
  assert.equal(pl.expenses, 110);
  assert.equal(pl.income, 0);
});

test("document search, corrections and rule deletion require ownership", async () => {
  const search = `documents/search?q=${privateMarker}&userId=${other.id}`;
  assert.deepEqual(await json("GET", search, primary), { results: [], stats: { documentCount: 0 } });
  assert.equal((await json("GET", search, other)).results[0].title, privateMarker);
  await json("GET", `documents/${transaction.id}/download`, primary, undefined, 404);
  await json("GET", `documents/${transaction.id}/download`, other, undefined, 404);
  const foreignRows = await json("GET", "transactions", other);
  assert.ok(!JSON.stringify(foreignRows).includes("storage.googleapis.com"));
  await json("POST", "eval", primary, { transactionId: transaction.id, correctedData: { seller_name: "Wrong owner" } }, 404);
  await json("POST", "eval", other, { transactionId: transaction.id, correctedData: { seller_name: privateMarker } });
  assert.equal((await json("GET", "eval", primary)).totalCases, 0);
  assert.equal((await json("GET", "eval", other)).totalCases, 1);
  assert.deepEqual((await json("GET", "rules", primary)).rules, []);
  await json("DELETE", "rules", primary, { id: rule.id }, 403);
  await json("DELETE", "rules", accountant, { id: rule.id }, 404);
  assert.ok(await db.correctionRule.findUnique({ where: { id: rule.id } }));
});

test("legacy CA associations and pending requests confer no access", async () => {
  const workspace = await json("GET", `ca?caUserId=${accountant.id}`, primary);
  assert.equal(workspace.role, "CLIENT");
  const summary = { action: "clientSummary", clientId: other.id, ...period };
  await json("POST", "ca", accountant, summary, 404);
  await json("POST", "ca", primary, { action: "invite", caUserId: accountant.id, phone: other.phone }, 400);
  await json("POST", "ca", accountant, { action: "invite", phone: other.phone }, 202);
  await json("POST", "ca", accountant, summary, 404);
  assert.deepEqual((await json("GET", "ca", accountant)).clients, []);

  const accept = { action: "accept", organizationId: accountant.organization.id };
  await json("POST", "ca", primary, accept, 404);
  assert.equal((await json("GET", "ca", other)).invitations.length, 1);
  await json("POST", "ca", other, accept);
  assert.equal((await json("GET", "ca", accountant)).clients[0].id, other.id);
  const permitted = await json("POST", "ca", accountant, summary);
  assert.equal(permitted.totalExpenses, 8400);
  assert.equal(permitted.transactions[0].sellerName, privateMarker);
  await json("POST", "ca", other, { ...accept, action: "revoke" });
  await json("POST", "ca", accountant, summary, 404);
});

test("ITR and profile reads and writes retain the session owner", async () => {
  const profile = await json("GET", `auth/profile?userId=${other.id}`, primary);
  assert.equal(profile.user.id, primary.id);
  await json("PUT", "auth/profile", primary, { userId: other.id, name: primary.name, role: "CA" });
  await json("PUT", "auth/profile", primary, { name: "  " }, 400);
  await json("PUT", "auth/profile", primary, { name: primary.name, email: "not-an-email" }, 400);
  await json("PUT", "settings", primary, { name: primary.organization.name, gstin: "27AAACR5055K1Z8" }, 400);
  const saved = await json("PUT", "settings", primary, { name: primary.organization.name, gstin: "27aaacr5055k1z7", stateCode: "29" });
  assert.equal(saved.org.gstin, "27AAACR5055K1Z7");
  assert.equal(saved.org.stateCode, "27");
  assert.equal((await db.user.findUnique({ where: { id: primary.id } })).role, "CLIENT");
  assert.equal((await db.user.findUnique({ where: { id: other.id } })).name, privateMarker);
  assert.equal((await json("GET", "settings", other)).org.id, other.organization.id);

  const yearPath = `itr/${ay}?userId=${other.id}`;
  await json("GET", yearPath, primary, undefined, 404);
  await json("PATCH", yearPath, primary, { userId: other.id, status: "REVIEWED" }, 404);
  await json("DELETE", yearPath, primary, undefined, 404);
  assert.ok((await json("GET", yearPath, other)).computation);
  assert.ok(!JSON.stringify(await json("GET", "itr", primary)).includes(privateMarker));
  await json("GET", `itr/export?ay=${ay}`, primary, undefined, 404);
  assert.equal((await json("GET", `itr/export?ay=${ay}`, other)).marker, privateMarker);
  assert.deepEqual((await json("GET", `itr/deductions?ay=${ay}`, primary)).proofs, []);
  await json("POST", "itr/deductions", primary, { assessmentYear: ay, section: "80C", amount: 5, userId: other.id }, 404);
  const reconciliation = await json("POST", "itr/reconcile", primary, { assessmentYear: ay, userId: other.id });
  assert.ok(!JSON.stringify(reconciliation).includes(transaction.id));
});

test("local GSTIN validation, untrusted invoice text and unsafe uploads", async () => {
  const gst = await json("GET", "gstin/27AAACR5055K1Z7", primary);
  assert.equal(gst.status, "unverified");
  await json("GET", "gstin/27AAACR5055K1Z8", primary, undefined, 400);
  const seller = { name: "Seller", gstin: primary.organization.gstin, address: "", state: "Maharashtra", stateCode: "27" };
  const html = await expectStatus(await request("POST", "invoices/generate", primary, { json: {
    seller,
    buyer: { ...seller, name: "<script>text</script>" },
    invoiceNumber: `PREVIEW-${prefix}`, invoiceDate: "2026-03-31", items: [{ description: "Item", hsnCode: "9983", quantity: 1, rate: 100, gstRate: 18 }], supplyType: "intra_state",
  } }), 200);
  assert.ok(html.includes("&lt;script&gt;text&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"));
  for (const route of ["bank-statement", "documents/process", "extract", "import"]) {
    const form = new FormData();
    form.set("file", new Blob(["not an image"], { type: "image/png" }), "bill.png");
    await expectStatus(await request("POST", route, primary, { body: form }), 415);
  }
});

test("admin routes refuse non-admin accounts", async () => {
  await json("GET", "admin/users", primary, undefined, 403);
  await json("POST", "admin/users", primary, { phone: "+919000000001" }, 403);
  await json("PATCH", "admin/users", primary, { userId: other.id, action: "revokeAccess" }, 403);
  await json("GET", "admin/activity", primary, undefined, 403);
  await json("PATCH", "admin/activity", primary, { feedbackId: "x" }, 403);
  assert.equal((await db.user.findUnique({ where: { id: other.id } })).suspendedAt, null);
});

test("landing experiment events accept only known headlines and events", async () => {
  await expectStatus(await request("POST", "experiment", null, { json: { experiment: "hero-2026-12-offer", variant: "leaks", event: "view" } }), 204);
  await expectStatus(await request("POST", "experiment", null, { json: { experiment: "hero-2026-12-offer", variant: "made-up", event: "view" } }), 400);
  await expectStatus(await request("POST", "experiment", null, { json: { experiment: "hero-2026-12-offer", variant: "leaks", event: "signup" } }), 400);
  assert.equal(await db.experimentEvent.count({ where: { variant: "leaks", event: "view" } }) >= 1, true);
});

test("admins use accountant access as business owners", async () => {
  const admin = await actor({ label: `Admin-${prefix}`, role: "ADMIN" });
  assert.equal((await json("GET", "ca", admin)).role, "CLIENT");
  // Reaching month validation (400) instead of 403 proves the admin passed the role check.
  await json("GET", "return-reviews", admin, undefined, 400);
});

test("feedback is recorded for the signed-in account only", async () => {
  await json("POST", "feedback", primary, { userId: other.id, message: "Scan page is slow", page: "/scan" }, 201);
  const saved = await db.feedback.findFirst({ where: { message: "Scan page is slow" }, orderBy: { createdAt: "desc" } });
  assert.equal(saved.userId, primary.id);
});

test("chat context and rate limits are scoped by the authenticated account", async () => {
  for (let attempt = 0; attempt < 10; attempt++) await json("POST", "chat", primary, { userId: other.id, message: "" }, 400);
  await json("POST", "chat", primary, { message: "" }, 429);
  await json("POST", "chat", other, { userId: primary.id, message: "" }, 400);
});

function fixturePdf(text, pageCount = 1) {
  const references = Array.from({ length: pageCount }, (_, index) => `${index + 5} 0 R`);
  const content = `BT /F1 12 Tf 50 200 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${references.join(" ")}] /Count ${pageCount} >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...references.map(() => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 3 0 R >>"),
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  return pdf + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

function upload(name, type, content, extra = {}) {
  const form = new FormData();
  form.set("file", new Blob([content], { type }), name);
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return { body: form };
}

test("authenticated uploads persist exclusively to their sender and respect resource limits", async () => {
  const marker = `Document-${prefix}`;
  const form = upload("document.pdf", "application/pdf", fixturePdf(`Tax invoice ${marker} with taxable value of 900 rupees`), { userId: other.id });
  const result = JSON.parse(await expectStatus(await request("POST", "documents/process", primary, form), 200));
  assert.equal(result.extraction, null);
  assert.equal((await db.processedDocument.findUnique({ where: { id: result.documentId } })).userId, primary.id);
  assert.equal((await json("GET", `documents/search?q=${marker}`, primary)).results[0].id, result.documentId);
  assert.deepEqual((await json("GET", `documents/search?q=${marker}`, other)).results, []);

  const countBeforeFallback = await db.transaction.count({ where: { userId: primary.id } });
  const usageBefore = await json("GET", "billing", primary);
  const fallback = upload("capture.pdf", "application/pdf", fixturePdf(`Tax invoice ${marker} fallback text`), { userId: other.id });
  const review = JSON.parse(await expectStatus(await request("POST", "extract", primary, fallback), 503));
  assert.match(review.error, /could not read this bill/i);
  assert.equal(await db.transaction.count({ where: { userId: primary.id } }), countBeforeFallback);
  assert.equal((await json("GET", "billing", primary)).captureUsed, usageBefore.captureUsed);

  const largePdf = upload("pages.pdf", "application/pdf", fixturePdf("Page limit fixture", 41));
  await expectStatus(await request("POST", "documents/process", primary, largePdf), 413);
  const oversized = upload("oversized.pdf", "application/pdf", Buffer.alloc(8 * 1024 * 1024 + 1));
  await expectStatus(await request("POST", "documents/process", primary, oversized), 413);

  const importedName = `Imported-${prefix}`;
  const csv = upload("transactions.csv", "text/csv", `date,invoice,vendor,amount\n2026-03-31,${importedName},Synthetic Vendor,100`, { userId: other.id });
  const imported = JSON.parse(await expectStatus(await request("POST", "import", primary, csv), 200));
  assert.equal(imported.imported, 1);
  const importedRows = await db.transaction.findMany({ where: { invoiceNumber: importedName } });
  assert.deepEqual(importedRows.map(({ userId }) => userId), [primary.id]);

  const statement = upload("statement.csv", "text/csv",
    "Date,Description,Debit,Credit,Balance\n01/03/2026,Deposit,0,100,100\n02/03/2026,Purchase,25,0,75",
    { save: "true", userId: other.id });
  const saved = JSON.parse(await expectStatus(await request("POST", "bank-statement", primary, statement), 200));
  assert.equal(saved.saved, true);
  assert.equal((await db.bankStatement.findUnique({ where: { id: saved.statementId } })).userId, primary.id);

  await json("POST", "itr", primary, { assessmentYear: ay, persist: true, userId: other.id, income: { salary: 300000 } });
  assert.equal((await json("GET", `itr/${ay}`, primary)).computation.userId, primary.id);
  assert.equal((await json("GET", `itr/export?ay=${ay}`, other)).marker, privateMarker);
});

test("personal AI settings are account-bound, encrypted, replaceable and absent from exports", async () => {
  const owner = await actor({ label: `AI-${prefix}` });
  const key = `gsk_${randomUUID()}`;
  const set = { provider: "groq", allowFallback: false, key, userId: other.id };
  const path = "settings/ai";
  const initial = await json("GET", path, owner);
  assert.equal(initial.provider, null);
  assert.equal(initial.limit, 12);
  assert.equal(initial.storageReady, true);
  await json("PUT", path, owner, { ...set, provider: "openrouter" }, 400);
  await json("PUT", path, owner, { ...set, provider: "gemini" }, 400);
  await json("PUT", path, owner, { ...set, key: `${key},${key}` }, 400);
  const saved = await json("PUT", path, owner, set);
  assert.equal(saved.provider, "groq");
  assert.equal(saved.allowFallback, false);
  assert.ok(!JSON.stringify(saved).includes(key));
  assert.equal((await json("GET", path, other)).provider, null);
  const lookup = () => db.aiCredential.findUnique({ where: { userId: owner.id } });
  const first = await lookup();
  assert.ok(!Buffer.from(first.encryptedKey).includes(key));
  const exported = JSON.stringify(await json("GET", "account/export", owner));
  assert.ok(!exported.includes(key) && !exported.includes("encryptedKey"));
  await json("PUT", path, owner, { provider: "groq", allowFallback: true });
  assert.equal((await lookup()).allowFallback, true);
  await json("PUT", path, owner, { ...set, key: `gsk_${randomUUID()}` });
  assert.notDeepEqual((await lookup()).encryptedKey, first.encryptedKey);
  await json("DELETE", path, other, { userId: owner.id });
  assert.ok(await lookup());
  assert.equal((await json("DELETE", path, owner)).provider, null);
  assert.equal(await lookup(), null);
});

test("bill edits preserve original line IDs, quantity precision and discounts, and reject invalid amounts", async () => {
  const owner = await actor({ label: `Bill-edit-${prefix}`, gstin: "27AAACR5055K1Z7" });
  const bill = {
    invoiceNumber: "EDIT-01", invoiceDate: "2026-11-18", transactionDirection: "INCOME",
    subtotal: "1,000", totalIgst: 180, totalCess: 10, gstRatePercent: 18, hsnCode: "4820",
  };
  await json("POST", "transactions", owner, bill, 400);
  const sale = { ...bill, placeOfSupplyCode: "29" };
  await json("POST", "transactions", owner, { ...sale, totalIgst: "I80" }, 400);
  const { transaction: saved } = await json("POST", "transactions", owner, sale, 201);
  const [line] = saved.lineItems;
  assert.equal(Number(line.lineTotal), 1190);
  assert.equal(Number(line.cessAmount), 10);
  await db.lineItem.update({ where: { id: line.id }, data: { discountAmount: 25, igstRate: 18 } });
  const path = `transactions/${saved.id}`;
  await json("PATCH", path, owner, { lineItems: [{ ...line, id: "stale" }] }, 409);
  await json("PATCH", path, owner, { lineItems: [{ ...line, taxableValue: "oops" }] }, 400);
  const updated = await json("PATCH", path, owner, { lineItems: [{ ...line, description: "Paper", quantity: "2.1234" }] });
  const [edited] = updated.transaction.lineItems;
  assert.equal(edited.id, line.id);
  assert.equal(edited.description, "Paper");
  assert.equal(Number(edited.discountAmount), 25);
  assert.equal(Number(edited.igstRate), 18);
  assert.equal(Number(edited.quantity), 2.1234);
  await json("POST", "transactions", owner, { ...sale, invoiceNumber: "EDIT-02" }, 201);
  const first = await json("GET", "transactions?limit=1&page=1", owner);
  const second = await json("GET", "transactions?limit=1&page=2", owner);
  assert.equal(first.pages, 2);
  assert.notEqual(first.transactions[0].id, second.transactions[0].id);
});

async function firebaseAuth(method, payload) {
  const response = await fetch(`http://${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(localTimeout(5_000)),
  });
  assert.equal(response.status, 200, `Firebase emulator ${method} failed with HTTP ${response.status}`);
  return response.json();
}

async function verifyDemoPhone(phoneNumber) {
  const { sessionInfo } = await firebaseAuth("sendVerificationCode", { phoneNumber });
  const response = await fetch(`http://${authEmulator}/emulator/v1/projects/${demoProject}/verificationCodes`, {
    signal: AbortSignal.timeout(localTimeout(5_000)),
  });
  assert.equal(response.status, 200);
  const { verificationCodes } = await response.json();
  const verification = verificationCodes.find((entry) => entry.sessionInfo === sessionInfo || entry.phoneNumber === phoneNumber);
  assert.ok(verification);
  return firebaseAuth("signInWithPhoneNumber", { sessionInfo, code: verification.code ?? verification.sessionCode });
}

test("Firebase phone OTP binds the legacy account and a replacement Firebase identity cannot claim it", {
  skip: !authEmulator && "Start the Firebase Auth emulator to run this check",
}, async () => {
  const legacy = await actor({ label: `Legacy-OTP-${prefix}` });
  const original = await verifyDemoPhone(legacy.phone);
  await json("POST", "auth/session", undefined, { idToken: original.idToken }, 400);
  await json("POST", "auth/session", undefined, { idToken: original.idToken, acceptedTerms: "outdated" }, 400);
  const login = await request("POST", "auth/session", undefined, { json: { idToken: original.idToken, acceptedTerms } });
  assert.equal(JSON.parse(await expectStatus(login, 200)).user.id, legacy.id);
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  const token = cookie.match(/^session=([^;]+)/)[1];
  const account = await db.user.findUnique({ where: { id: legacy.id } });
  assert.equal(account.firebaseUid, original.localId);
  assert.equal(account.termsVersion, acceptedTerms);
  assert.ok(account.termsAcceptedAt);
  assert.equal((await json("GET", "auth/profile", { token })).user.id, legacy.id);
  assert.equal(await db.session.count({ where: { token } }), 0);
  await json("POST", "auth/logout", { token });
  await json("GET", "auth/profile", { token }, undefined, 401);

  // A password only signs in once it is linked to a phone-verified account.
  const stranger = await firebaseAuth("signUp", { email: `stranger-${prefix}@example.com`, password: "stranger-pass-1", returnSecureToken: true });
  await json("POST", "auth/session", undefined, { idToken: stranger.idToken, acceptedTerms }, 401);
  const email = `legacy-${prefix}@example.com`;
  await firebaseAuth("update", { idToken: original.idToken, email, password: "legacy-pass-1", returnSecureToken: true });
  const viaPassword = await firebaseAuth("signInWithPassword", { email, password: "legacy-pass-1", returnSecureToken: true });
  assert.equal((await json("POST", "auth/session", undefined, { idToken: viaPassword.idToken, acceptedTerms })).user.id, legacy.id);

  await firebaseAuth("delete", { idToken: viaPassword.idToken });
  await json("POST", "auth/session", undefined, { idToken: original.idToken, acceptedTerms }, 401);
  const replacement = await verifyDemoPhone(legacy.phone);
  assert.notEqual(replacement.localId, original.localId);
  await json("POST", "auth/session", undefined, { idToken: replacement.idToken, acceptedTerms }, 409);
  assert.equal((await db.user.findUnique({ where: { id: legacy.id } })).firebaseUid, original.localId);

  const newPhone = "+1" + BigInt("0x" + randomUUID().slice(0, 8)).toString().padStart(10, "0");
  const newcomer = await verifyDemoPhone(newPhone);
  const registrationResponse = await request("POST", "auth/session", undefined, { json: { idToken: newcomer.idToken, acceptedTerms } });
  const registration = JSON.parse(await expectStatus(registrationResponse, 200));
  const newToken = registrationResponse.headers.get("set-cookie").match(/^session=([^;]+)/)[1];
  assert.equal((await db.user.findUnique({ where: { id: registration.user.id } })).firebaseUid, newcomer.localId);
  await json("POST", "account/deletion", { token: newToken }, { confirmation: "DELETE" }, 202);
  await json("POST", "auth/session", undefined, { idToken: newcomer.idToken, acceptedTerms }, 409);
  await db.user.update({ where: { id: registration.user.id }, data: { deletionRequestedAt: new Date(0) } });
  assert.equal((await processDeletionJobs()).deleted, 1);
  await json("POST", "auth/session", undefined, { idToken: newcomer.idToken, acceptedTerms }, 401);
});

test("document quotas are atomic and isolated across accounts", async () => {
  const account = await actor({ label: `Quota-${prefix}` });
  const summary = await json("GET", "billing", account);
  assert.equal(summary.id, "free");
  assert.equal(summary.captureLimit, 5);
  assert.equal(summary.aiRequestLimit, 12);
  const periodStart = new Date(summary.periodStart + "T00:00:00.000Z");
  await db.usageCounter.create({ data: { userId: account.id, resource: "CAPTURE", periodStart, used: 4 } });
  const valid = (suffix) => upload(`quota-${suffix}.pdf`, "application/pdf", fixturePdf(`Tax invoice for synthetic quota account ${suffix}`));
  const first = await Promise.all([
    request("POST", "documents/process", account, valid("first")),
    request("POST", "documents/process", account, valid("second")),
  ]);
  assert.deepEqual(first.map((reply) => reply.status).sort(), [200, 429]);
  for (const reply of first) await reply.body?.cancel();
  const after = await json("GET", `billing?userId=${other.id}`, account);
  assert.equal(after.captureUsed, 5);
  assert.equal(after.aiRequestsUsed, 0);
  assert.equal(await db.processedDocument.count({ where: { userId: account.id } }), 1);
  const unread = JSON.parse(await expectStatus(await request("POST", "extract", account, valid("third")), 429));
  assert.match(unread.error, /limit|allowance/i);
  assert.notEqual((await json("GET", `billing?userId=${account.id}`, other)).captureUsed, 5);
});

test("local checkout requires a signed paid event and handles retries and expiry", async () => {
  const account = await actor({ label: `Payments-${prefix}` });
  const initial = await json("GET", "billing", account);
  assert.equal(initial.id, "free");
  assert.equal(initial.checkoutEnabled, true);
  await json("POST", "billing", account, undefined, 503);
  await db.organization.update({
    where: { id: account.organization.id },
    data: { address: "Mock recipient address", city: "Bengaluru", state: "Karnataka", stateCode: "29" },
  });
  const attempts = await Promise.all([
    request("POST", "billing", account, { json: { userId: other.id } }),
    request("POST", "billing", account),
  ]);
  assert.ok(attempts.some((response) => response.status === 200));
  let checkout;
  for (const response of attempts) {
    if (response.status === 200) {
      const result = await response.json();
      if (checkout) assert.equal(checkout.checkoutUrl, result.checkoutUrl);
      checkout = result;
    } else await expectStatus(response, 409);
  }
  const repeated = await json("POST", "billing", account);
  assert.equal(checkout.checkoutUrl, repeated.checkoutUrl);
  assert.equal(checkoutRequests, 1);
  const row = await db.subscription.findUnique({ where: { userId: account.id } });
  assert.equal(row.status, "PENDING");
  assert.equal(await db.subscription.findUnique({ where: { userId: other.id } }), null);
  assert.equal((await json("GET", "billing", account)).id, "free");

  const now = Math.floor(Date.now() / 1000);
  const paidThrough = now + 86400;
  const subscription = { id: row.providerSubscriptionId, plan_id: razorpayPlan, current_end: paidThrough };
  const payment = { id: `pay_${prefix}`, status: "captured", currency: "INR", amount: 49900 };
  function deliver(event, { id = randomUUID(), time = now, paymentBody = payment, signed = true } = {}) {
    const raw = JSON.stringify({
      event, created_at: time, payload: { subscription: { entity: subscription }, payment: { entity: paymentBody } },
    });
    const signature = createHmac("sha256", paymentSecret).update(raw).digest("hex");
    return request("POST", "billing/webhook", undefined, {
      body: raw, headers: {
        "Content-Type": "application/json", "X-Razorpay-Event-Id": id,
        "X-Razorpay-Signature": signed ? signature : "invalid-signature",
      },
    });
  }
  await expectStatus(await deliver("subscription.charged", { signed: false }), 403);
  await expectStatus(await deliver("subscription.charged", { paymentBody: { ...payment, amount: 100 } }), 400);
  await expectStatus(await deliver("subscription.activated"), 200);
  assert.equal((await json("GET", "billing", account)).id, "free");
  const eventId = randomUUID();
  const confirmations = await Promise.all([
    deliver("subscription.charged", { id: eventId }),
    deliver("subscription.charged", { id: eventId }),
  ]);
  for (const confirmation of confirmations) await expectStatus(confirmation, 200);
  assert.equal(await db.billingWebhookReceipt.count({ where: { id: eventId } }), 1);
  await expectStatus(await deliver("subscription.charged"), 200);
  const invoice = await db.billingInvoice.findUnique({ where: { paymentId: payment.id } });
  assert.equal(invoice.userId, account.id);
  assert.equal(invoice.totalPaise, 49900);
  assert.equal(invoice.snapshot.amounts.taxable + invoice.snapshot.amounts.igst, 49900);
  assert.equal(await db.billingInvoice.count({ where: { userId: account.id } }), 1);
  const html = await expectStatus(await request("GET", `billing/invoices/${payment.id}`, account), 200);
  assert.match(html, /Mock recipient address/);
  assert.match(html, /IGST/);
  await json("GET", `billing/invoices/${payment.id}`, other, undefined, 404);
  const refunds = `billing/invoices/${payment.id}?refunds=1`;
  await json("GET", refunds, other, undefined, 404);
  assert.deepEqual(await json("GET", refunds, account), { refunds: [{ amountPaise: 7000, status: "processed" }] });
  await db.organization.update({ where: { id: account.organization.id }, data: { address: "New address after invoice" } });
  assert.equal(await expectStatus(await request("GET", `billing/invoices/${payment.id}`, account), 200), html);
  assert.equal((await json("GET", "billing", account)).id, "pro");
  const paidPlan = await json("GET", "billing", account);
  assert.equal(paidPlan.captureLimit, 100);
  assert.equal(paidPlan.aiRequestLimit, 220);
  assert.equal(paidPlan.monthlyPricePaise, 49900);
  await json("POST", "account/deletion", account, { confirmation: "DELETE" }, 409);
  assert.equal((await json("GET", "billing", other)).id, "free");
  await expectStatus(await deliver("subscription.pending", { time: now - 5 }), 200);
  const active = (await json("GET", "billing", account)).subscription;
  assert.equal(active.status, "ACTIVE");
  assert.match(active.cancellationKey, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(active).includes(row.providerSubscriptionId));
  const headers = { "X-Go2GST-Cancel-At-Cycle-End": active.cancellationKey };
  await json("POST", "billing/cancel", account, undefined, 400);
  await expectStatus(await request("POST", "billing/cancel", other, { headers, json: { userId: account.id } }), 409);
  await expectStatus(await request("POST", "billing/cancel", account, { headers: { ...headers, "Sec-Fetch-Site": "cross-site" } }), 403);
  assert.equal(cancellationRequests.length, 0);
  const cancel = () => request("POST", "billing/cancel", account, { headers, json: { userId: other.id, cancel_at_cycle_end: false } });
  for (const response of await Promise.all([cancel(), cancel()])) {
    assert.ok([200, 202].includes(response.status));
    const { subscription: result } = await response.json();
    assert.equal(result.cancellation, response.status === 200 ? "scheduled" : "unconfirmed");
  }
  await expectStatus(await cancel(), 200);
  assert.deepEqual(cancellationRequests, [{ id: row.providerSubscriptionId, body: { cancel_at_cycle_end: true } }]);
  const scheduled = await json("GET", "billing", account);
  assert.equal(scheduled.id, "pro");
  assert.deepEqual(scheduled.subscription, { ...active, cancellation: "scheduled", cancellationKey: null });
  assert.equal(scheduled.subscription.paidThrough, new Date(paidThrough * 1000).toISOString());
  await json("POST", "billing", account, undefined, 409);
  await expectStatus(await deliver("subscription.halted", { time: now + 1 }), 200);
  assert.equal((await json("GET", "billing", account)).subscription.status, "PAST_DUE");
  assert.equal((await json("GET", "billing", account)).id, "pro");
  await expectStatus(await deliver("subscription.cancelled", { time: now + 2 }), 200);
  await expectStatus(await cancel(), 200);
  assert.equal(cancellationRequests.length, 1);
  const ended = await json("GET", "billing", account);
  assert.equal(ended.subscription.status, "ENDED");
  assert.equal(ended.subscription.cancellation, null);
  assert.equal(ended.subscription.paidThrough, scheduled.subscription.paidThrough);
  assert.equal(ended.id, "pro");
  await json("POST", "billing", account, undefined, 409);
  await db.subscription.update({ where: { userId: account.id }, data: { paidThrough: new Date(0) } });
  assert.equal((await json("GET", "billing", account)).id, "free");

  await json("POST", "account/deletion", account, { confirmation: "DELETE" }, 202);
  await db.user.update({ where: { id: account.id }, data: { deletionRequestedAt: new Date(0) } });
  await processDeletionJobs();
  assert.equal((await db.billingInvoice.findUnique({ where: { paymentId: payment.id } })).userId, null);
  assert.equal(await db.user.findUnique({ where: { id: account.id } }), null);
});

test("cancellation distinguishes explicit rejection, stale confirmations and uncertain outcomes", async () => {
  const account = await actor({ label: `Cancel-${prefix}` });
  const where = { userId: account.id };
  await db.subscription.create({ data: {
    ...where, status: "ACTIVE", planId: "pro", providerPlanId: razorpayPlan,
    providerSubscriptionId: `sub_Reject${prefix}`, paidThrough: new Date(Date.now() + 86400_000),
  } });
  const current = async () => (await json("GET", "billing", account)).subscription;
  const cancel = (key) => request("POST", "billing/cancel", account, { headers: { "X-Go2GST-Cancel-At-Cycle-End": key } });
  const original = await current();
  await expectStatus(await cancel(original.cancellationKey), 502);
  assert.deepEqual(await current(), original);
  const id = `sub_Unknown${prefix}`;
  await db.subscription.update({ where, data: { providerSubscriptionId: id } });
  await expectStatus(await cancel(original.cancellationKey), 409);
  const replacement = await current();
  await expectStatus(await cancel(replacement.cancellationKey), 502);
  await expectStatus(await cancel(replacement.cancellationKey), 202);
  assert.equal(cancellationRequests.filter((entry) => entry.id === id).length, 1);
  assert.deepEqual(await current(), { ...replacement, cancellation: "unconfirmed", cancellationKey: null });
});

test("the one-time trial grants Pro without a checkout and expires automatically", async () => {
  const account = await actor({ label: `Trial-${prefix}` });
  const attempts = await Promise.all([request("POST", "billing/trial", account), request("POST", "billing/trial", account)]);
  assert.deepEqual(attempts.map((response) => response.status).sort(), [201, 409]);
  for (const reply of attempts) await reply.body?.cancel();
  const billing = await json("GET", "billing", account);
  assert.equal(billing.id, "pro");
  assert.equal(billing.captureLimit, 20);
  assert.equal(billing.aiRequestLimit, 44);
  assert.equal(billing.trial.available, false);
  assert.ok(new Date(billing.trial.endsAt) > new Date());
  assert.equal(await db.subscription.findUnique({ where: { userId: account.id } }), null);
  await db.user.update({ where: { id: account.id }, data: { trialStartedAt: new Date(0) } });
  assert.equal((await json("GET", "billing", account)).id, "free");
  await json("POST", "billing/trial", account, undefined, 409);
});

async function processDeletionJobs() {
  // Let the HTTP pool retire idle connections while the worker runs.
  const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/process-account-deletions.ts"], {
    encoding: "utf8", timeout: localTimeout(20_000), env: { ...process.env, ...emulatorCredentials },
  });
  return JSON.parse(stdout);
}

test("account export is scoped and deletion requires recent sign-in, revokes access and purges data after the grace period", async () => {
  const account = await actor({ label: `Portable-${prefix}` });
  const owned = await db.transaction.create({ data: { userId: account.id, invoiceNumber: `OWN-${prefix}`, grandTotal: 150 } });
  const statementKey = { userId: account.id, gstin: "27AAACR5055K1Z7", period: "2026-03" };
  await db.gstr2bStatement.create({ data: { ...statementKey, documents: [], excluded: [] } });
  const draft = await db.vendorFollowUp.create({ data: {
    userId: account.id, buyerGstin: statementKey.gstin, supplierGstin: "29AAACR5055K1Z3", period: statementKey.period,
    documents: [], message: "Synthetic private draft",
  } });
  const archive = await request("GET", `account/export?userId=${other.id}`, account);
  assert.match(archive.headers.get("content-disposition"), /attachment/);
  const payload = JSON.parse(await expectStatus(archive, 200));
  assert.equal(payload.profile.id, account.id);
  assert.equal(payload.transactions[0].id, owned.id);
  assert.equal(payload.gstr2bStatements[0].period, statementKey.period);
  assert.equal(payload.vendorFollowUps[0].id, draft.id);
  assert.ok(!JSON.stringify(payload).includes(privateMarker));
  assert.ok(!JSON.stringify(payload).includes(account.token));
  assert.equal(Object.hasOwn(payload.organization, "inviteCode"), false);

  await json("POST", "account/deletion", account, { confirmation: "NO" }, 400);
  await db.session.updateMany({ where: { userId: account.id }, data: { createdAt: new Date(0) } });
  await json("POST", "account/deletion", account, { confirmation: "DELETE" }, 403);
  await db.session.updateMany({ where: { userId: account.id }, data: { createdAt: new Date() } });
  await json("POST", "account/deletion", other, { confirmation: "DELETE" }, 409);
  await json("POST", "account/deletion", account, { confirmation: "DELETE" }, 202);
  await json("GET", "account/export", account, undefined, 401);
  await processDeletionJobs();
  assert.ok(await db.user.findUnique({ where: { id: account.id } }));
  await db.user.update({ where: { id: account.id }, data: { deletionRequestedAt: new Date(0) } });
  assert.equal((await processDeletionJobs()).deleted, 1);
  assert.equal(await db.user.findUnique({ where: { id: account.id } }), null);
  assert.equal(await db.transaction.findUnique({ where: { id: owned.id } }), null);
  assert.equal(await db.gstr2bStatement.findUnique({ where: { userId_gstin_period: statementKey } }), null);
  assert.equal(await db.vendorFollowUp.findUnique({ where: { id: draft.id } }), null);
  assert.equal(await db.organization.findUnique({ where: { id: account.organization.id } }), null);
  assert.ok(await db.user.findUnique({ where: { id: other.id } }));
});

test("sale import, repair, B2B/B2C export and reverse-charge payment survive reconciliation", async () => {
  const account = await actor({ label: `Filing-${prefix}`, gstin: "27AABCU9603R1ZN" });
  const supplier = "29AABCU9603R1ZJ";
  const month = { month: 11, year: 2026 };
  const csv = [
    "date,type,invoice,party,gstin,amount,igst,hsn,pos",
    `18/11/2026,Sales,B2B-1,Buyer,${supplier},1000,180,4820,`,
    "18/11/2026,SALE,B2C-2,Walk in,,1000,180,4820,",
    "18/11/2026,Sale,B2C-3,Buyer,,1000,180,4820,19",
  ].join("\n");
  const imported = JSON.parse(await expectStatus(await request("POST", "import", account, upload("sales.csv", "text/csv", csv)), 200));
  assert.equal(imported.imported, 3);
  assert.equal(imported.warnings.length, 1);
  const sales = await json("GET", "transactions?direction=INCOME&year=2026", account);
  const incomplete = sales.transactions.find((t) => t.invoiceNumber === "B2C-2");
  assert.equal(incomplete.placeOfSupplyCode, null);
  const check = await json("POST", "gstr1", account, { ...month, intent: "check" });
  assert.equal(check.draft, null);
  assert.deepEqual(check.issues.map((i) => i.invoice), ["B2C-2"]);
  await json("POST", "gstr1", account, month, 422);
  await json("POST", "gstr1", account, { ...month, intent: "download" }, 422);
  await json("PATCH", `transactions/${incomplete.id}`, account, { placeOfSupplyCode: "29" });
  const exported = await json("POST", "gstr1", account, { ...month, intent: "download" });
  assert.equal(exported.b2b[0].ctin, supplier);
  assert.equal(exported.b2b[0].inv[0].pos, "29");
  assert.deepEqual(exported.b2cs.map((row) => row.pos).sort(), ["19", "29"]);
  assert.equal(exported.hsn.hsn_b2b[0].iamt, 180);
  assert.equal(exported.hsn.hsn_b2c[0].iamt, 360);

  const bills = ["RCM", "MATCH", "MISMATCH", "UNKNOWN"];
  for (const invoiceNumber of bills) {
    await json("POST", "transactions", account, {
      transactionDirection: "EXPENSE", invoiceNumber, sellerGstin: supplier, invoiceDate: "18/11/2026",
      subtotal: 100, totalIgst: 18, grandTotal: 118, itcEligible: true, reverseCharge: invoiceNumber === "RCM",
    }, 201);
  }
  const before = await json("POST", "gstr3b", account, month);
  assert.equal(before.netITC.igst, 0);
  assert.equal(before.reverseChargeTax.igst, 18);
  assert.equal(before.netPayable.igst, 558);
  const statement = { gstin: account.organization.gstin, fp: "112026", docdata: { b2b: [{ ctin: supplier,
    inv: bills.slice(1).map((inum) => ({
      inum, dt: "18-11-2026", txval: 100, igst: inum === "MISMATCH" ? 17 : 18, itcavl: inum === "UNKNOWN" ? undefined : "Y",
    })),
  }] } };
  await expectStatus(await request("POST", "reconciliation", account, upload("2b.json", "application/json", JSON.stringify(statement))), 200);
  const after = await json("POST", "gstr3b", account, month);
  assert.equal(after.reverseChargeTax.igst, 18);
  assert.equal(after.netITC.igst, 18);
  assert.equal(after.netPayable.igst, 540);
  assert.equal(after.pendingCreditReview, 1);
  assert.equal(after.unmatchedPurchases, 2);
});

test("GSTR-2B import reconciles against the owner's books and saves an isolated monthly statement", async () => {
  const account = await actor({ label: `Recon-${prefix}`, gstin: "27AAACR5055K1Z7" });
  const supplier = "29AAACR5055K1Z3";
  const matchedReference = `MATCH-${prefix}`.toUpperCase();
  const missingReference = `MISSING-${prefix}`.toUpperCase();
  const bill = { sellerGstin: supplier, sellerName: "Synthetic supplier", subtotal: 100, totalIgst: 18, itcEligible: true };
  await db.transaction.createMany({ data: [
    { ...bill, userId: account.id, invoiceNumber: matchedReference, invoiceDate: new Date("2026-01-25T00:00:00Z") },
    { ...bill, userId: account.id, invoiceNumber: missingReference, invoiceDate: new Date("2026-02-10T00:00:00Z") },
    { ...bill, userId: other.id, invoiceNumber: `OTHER-${prefix}`, invoiceDate: new Date("2026-02-10T00:00:00Z") },
  ] });
  const payload = (gstin) => ({ data: { gstin, rtnprd: "022026", docdata: { b2b: [{ ctin: supplier, inv: [
    { inum: matchedReference, dt: "25-01-2026", txval: 100, igst: 18, itcavl: "Y" },
  ] }] } } });
  await expectStatus(await request("POST", "reconciliation", account, upload("2b.json", "application/json", JSON.stringify(payload(supplier)))), 422);
  const form = upload("2b.json", "application/json", JSON.stringify(payload(account.organization.gstin)), { userId: other.id });
  const parsed = JSON.parse(await expectStatus(await request("POST", "reconciliation", account, form), 200));
  assert.deepEqual(parsed.counts, { matched: 1, mismatch: 0, missing_in_books: 0, missing_in_2b: 1, review: 0 });
  assert.equal(parsed.estimatedExposure, 1800);
  assert.equal(parsed.vendors[0].gstin, supplier);
  const saved = await json("GET", `reconciliation?period=2026-02&userId=${other.id}`, account);
  assert.deepEqual(saved, parsed);
  await json("GET", `reconciliation?period=2026-02&userId=${account.id}`, other, undefined, 404);
  const archive = await json("GET", "account/export", account);
  assert.equal(archive.gstr2bStatements.length, 1);
  const review = { action: "clientSummary", clientId: account.id, month: 2, year: 2026 };
  const monthClients = async () => (await json("GET", "ca?period=2026-02", accountant)).clients;
  const bulk = (clientIds, status = 200) => json("POST", "ca", accountant, { action: "bulkReconciliation", period: "2026-02", clientIds }, status);
  assert.ok(!(await monthClients()).some((client) => client.id === account.id));
  await json("POST", "ca", accountant, review, 404);
  await json("POST", "ca", accountant, { action: "invite", phone: account.phone }, 202);
  await json("POST", "ca", account, { action: "accept", organizationId: accountant.organization.id });
  assert.equal((await json("POST", "ca", accountant, review)).reconciliation.estimatedExposure, 1800);
  const monthlyStatus = (await monthClients()).find((client) => client.id === account.id);
  assert.equal(monthlyStatus.billCount, 1);
  assert.equal(monthlyStatus.hasStatement, true);
  const bulkResult = (await bulk([account.id])).results[0];
  assert.equal(bulkResult.clientId, account.id);
  assert.equal(bulkResult.reconciliation.estimatedExposure, 1800);
  assert.equal(Object.hasOwn(bulkResult, "transactions"), false);
  await bulk([account.id, account.id], 400);
  const outside = await actor({ label: `BulkOutside-${prefix}` });
  await bulk([account.id, outside.id], 404);
  await json("POST", "ca", account, { action: "revoke", organizationId: accountant.organization.id });
  await json("POST", "ca", accountant, review, 404);
  assert.ok(!(await monthClients()).some((client) => client.id === account.id));
  await bulk([account.id], 404);

  const prepared = await json("POST", "reconciliation/follow-ups", account, {
    action: "prepare", supplierGstin: supplier, period: "2026-02",
  }, 201);
  assert.ok(prepared.followUp.message.includes(missingReference));
  assert.ok(!prepared.followUp.message.includes(matchedReference));
  const bulkDrafts = await json("POST", "reconciliation/follow-ups", account, { action: "prepareTopSuppliers", period: "2026-02" }, 201);
  assert.deepEqual(bulkDrafts.followUps.map(({ id }) => id), [prepared.followUp.id]);
  await json("POST", "reconciliation/follow-ups", other, { action: "markSent", id: prepared.followUp.id }, 404);
  await json("POST", "reconciliation/follow-ups", account, { action: "markSent", id: prepared.followUp.id });
  assert.equal((await json("GET", "reconciliation/follow-ups", account)).followUps[0].status, "SENT");
  const later = { gstin: account.organization.gstin, fp: "032026", docdata: { b2b: [{ ctin: supplier, inv: [
    { inum: missingReference, dt: "10-02-2026", txval: 100, igst: 18, itcavl: "Y" },
  ] }] } };
  await expectStatus(await request("POST", "reconciliation", account, upload("later.json", "application/json", JSON.stringify(later))), 200);
  assert.equal((await json("GET", "reconciliation/follow-ups", account)).followUps[0].status, "RESOLVED");
});

test("GST reviews preserve the submitted copy and enforce current accountant consent for every decision", async () => {
  const account = await actor({ label: `Review-${prefix}`, gstin: "27AAACR5055K1Z7" });
  const outside = await actor({ label: `OtherCA-${prefix}`, role: "CA" });
  const period = "2026-02";
  const submit = { action: "submit", period, organizationId: accountant.organization.id };
  const invite = async () => {
    await json("POST", "ca", accountant, { action: "invite", phone: account.phone }, 202);
    await json("POST", "ca", account, { action: "accept", organizationId: accountant.organization.id });
  };
  const decide = (actor, id, decision, status = 200, reason) => json("POST", "return-reviews", actor, { action: "decide", id, decision, reason }, status);
  const draftRoute = (id) => `return-reviews?id=${id}`;
  await json("POST", "return-reviews", account, submit, 404);
  await invite();
  const sale = await db.transaction.create({ data: {
    userId: account.id, invoiceNumber: "REVIEW-001", invoiceDate: new Date("2026-02-10"), transactionDirection: "INCOME",
    sellerGstin: account.organization.gstin, subtotal: 100, grandTotal: 118, totalCgst: 9, totalSgst: 9,
    sellerStateCode: "27", buyerStateCode: "27", supplyType: "INTRA_STATE",
  } });
  await json("POST", "return-reviews", account, submit, 422);
  await db.lineItem.create({ data: {
    transactionId: sale.id, slNo: 1, hsnCode: "4820", taxableValue: 100, gstRatePercent: 18,
    cgstAmount: 9, sgstAmount: 9, quantity: 1, lineTotal: 118,
  } });
  const submissions = await Promise.all([request("POST", "return-reviews", account, { json: submit }), request("POST", "return-reviews", account, { json: submit })]);
  assert.deepEqual(submissions.map(({ status }) => status).sort(), [201, 409]);
  const { review } = await submissions.find(({ status }) => status === 201).json();
  const ordered = await json("GET", `return-reviews?period=${period}`, accountant);
  assert.equal(ordered.reviews.find(({ id }) => id === review.id).id, review.id);
  assert.ok(!Object.hasOwn(ordered.reviews[0], "snapshot"));
  const submitted = await json("GET", draftRoute(review.id), accountant);
  await json("GET", `${draftRoute(review.id)}&form=gstr1`, account, undefined, 409);
  assert.deepEqual(submitted.snapshot.gstr3b, await json("POST", "gstr3b", account, { month: 2, year: 2026 }));
  assert.deepEqual(submitted.snapshot.gstr1, await json("POST", "gstr1", account, { month: 2, year: 2026 }));
  await json("GET", draftRoute(review.id), outside, undefined, 404);
  await decide(outside, review.id, "APPROVED", 404);
  await decide(account, review.id, "APPROVED", 403);
  await db.transaction.update({ where: { id: sale.id }, data: { subtotal: 900 } });
  await decide(accountant, review.id, "APPROVED");
  await decide(accountant, review.id, "CHANGES_REQUESTED", 409, "Already decided");
  const approved = await json("GET", draftRoute(review.id), account);
  assert.deepEqual(approved.snapshot, submitted.snapshot);
  assert.equal(approved.decision, "APPROVED");
  assert.deepEqual(await json("GET", `${draftRoute(review.id)}&form=gstr1`, account), approved.snapshot.gstr1);
  await json("POST", "return-reviews", account, submit, 422);
  await db.transaction.update({ where: { id: sale.id }, data: { subtotal: 100 } });
  const { review: revision } = await json("POST", "return-reviews", account, submit, 201);
  await decide(accountant, revision.id, "CHANGES_REQUESTED", 400, "   ");
  await decide(accountant, revision.id, "CHANGES_REQUESTED", 200, "Check the sales register.");
  assert.equal((await json("GET", draftRoute(revision.id), account)).reason, "Check the sales register.");
  const { review: withdrawn } = await json("POST", "return-reviews", account, submit, 201);
  await json("POST", "ca", account, { action: "revoke", organizationId: accountant.organization.id });
  await decide(accountant, withdrawn.id, "APPROVED", 404);
  await json("GET", draftRoute(review.id), accountant, undefined, 404);
  assert.equal((await json("GET", draftRoute(withdrawn.id), account)).reviewerOrganizationId, null);
  const archive = await json("GET", "account/export", account);
  assert.equal(archive.returnReviews.length, 3);
  await invite();
  await decide(accountant, withdrawn.id, "APPROVED", 404);
  await json("POST", "return-reviews", account, submit, 201);
});
