import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { reportOperationalError } from "../src/lib/operational-errors.ts";

test("operational logs use OTLP and omit request details outside the allowlist", async () => {
  const requests = [];
  const receiver = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ endpoint: request.url, auth: request.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) });
    response.setHeader("Content-Type", "application/json");
    response.end("{}");
  }).listen(0, "127.0.0.1");
  await once(receiver, "listening");
  process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT = `http://127.0.0.1:${receiver.address().port}/v1/logs`;
  process.env.GO2GST_MONITORING_TOKEN = "synthetic-token";
  try {
    const details = { route: "/api/documents/[id]/download", method: "GET", userId: "synthetic-private-value" };
    await reportOperationalError("request_failed", details);
    await reportOperationalError("request_failed", details);
    assert.equal(requests.length, 1);
    const [exported] = requests;
    assert.equal(exported.endpoint, "/v1/logs");
    assert.equal(exported.auth, "Bearer synthetic-token");
    const [log] = exported.body.resourceLogs[0].scopeLogs[0].logRecords;
    assert.equal(log.body.stringValue, "request_failed");
    assert.equal(log.severityText, "ERROR");
    assert.deepEqual(log.attributes.map(({ key }) => key), ["http.route", "http.request.method"]);
    assert.ok(!JSON.stringify(exported.body).includes("synthetic-private-value"));
  } finally {
    receiver.close();
    delete process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
    delete process.env.GO2GST_MONITORING_TOKEN;
  }
});
