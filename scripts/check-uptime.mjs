import { setTimeout as delay } from "node:timers/promises";

// Require an explicit public HTTPS origin outside the scheduled workflow.
const origin = process.env.UPTIME_ORIGIN ?? "";
if (!/^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,63}\/?$/i.test(origin) || !URL.canParse(origin)) {
  console.error("Set UPTIME_ORIGIN to an HTTPS hostname without credentials, port, path or query.");
  process.exit(1);
}

async function probe(path, expectedStatus) {
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch(new URL(path, origin), {
      signal, redirect: "manual", cache: "no-store", headers: { Accept: "application/json" },
    });
    if (response.status !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      return `HTTP ${response.status}, expected 200 JSON`;
    }
    let body = "";
    for await (const chunk of response.body) {
      if (body.length + chunk.byteLength > 4096) return "oversize response";
      body += Buffer.from(chunk).toString();
    }
    const data = JSON.parse(body);
    if (data?.service !== "go2-gst" || data.status !== expectedStatus) return "unexpected health payload";
    return null;
  } catch (error) {
    if (signal.aborted) return "timeout";
    return error instanceof SyntaxError ? "invalid JSON" : "network or TLS failure";
  }
}

async function check(path, expectedStatus) {
  for (const [index, wait] of [0, 5_000, 15_000].entries()) {
    if (wait) await delay(wait);
    const failure = await probe(path, expectedStatus);
    console.log(`${path} attempt ${index + 1}: ${failure ?? "OK"}`);
    if (!failure) return;
  }
  process.exitCode = 1;
}

await Promise.all([check("/api/health", "ok"), check("/api/ready", "ready")]);
