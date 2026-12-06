type ErrorEvent =
  | "request_failed"
  | "session_creation_failed"
  | "extraction_failed"
  | "ai_capture_unavailable"
  | "ai_chat_failed"
  | "document_cleanup_failed"
  | "bank_statement_save_failed"
  | "billing_checkout_failed"
  | "billing_webhook_failed"
  | "telegram_update_failed";

type Details = { route?: string; method?: string; userId?: string };

const recentExports = new Map<string, number>();

function exportEndpoint() {
  const value = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
  if (!value) return null;
  const url = URL.parse(value);
  if (!url || url.username || url.password || url.search || url.hash) return null;
  if (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1")) return url;
  return null;
}

export async function reportOperationalError(event: ErrorEvent, details: Details = {}) {
  // Only route templates and HTTP methods go here. Error objects and anything
  // taken from a request body, path parameter, session or document stay out.
  const route = details.route && /^\/[a-z0-9/_.[\]()\-]{0,159}$/i.test(details.route) ? details.route : undefined;
  const method = details.method && /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(details.method) ? details.method : undefined;
  console.error(JSON.stringify({ event, route, method }));
  await recordForAdmins(event, route, method, details.userId);

  const endpoint = exportEndpoint();
  if (!endpoint) return;
  const now = Date.now();
  const key = `${event}:${route ?? ""}:${method ?? ""}`;
  if ((recentExports.get(key) ?? 0) > now - 10_000) return;
  if (recentExports.size > 250) {
    for (const [name, time] of recentExports) if (time < now - 10_000) recentExports.delete(name);
    if (recentExports.size > 250) return;
  }
  recentExports.set(key, now);

  const attribute = (key: string, stringValue: string) => ({ key, value: { stringValue } });
  const attrs = [];
  if (route) attrs.push(attribute("http.route", route));
  if (method) attrs.push(attribute("http.request.method", method));
  const token = process.env.GO2GST_MONITORING_TOKEN;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        resourceLogs: [{
          resource: { attributes: [attribute("service.name", "go2gst")] },
          scopeLogs: [{
            scope: { name: "go2gst.server" },
            logRecords: [{
              timeUnixNano: `${now}000000`,
              severityNumber: 17,
              severityText: "ERROR",
              body: { stringValue: event },
              attributes: attrs,
            }],
          }],
        }],
      }),
      signal: AbortSignal.timeout(1000),
      redirect: "error",
      cache: "no-store",
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error("Monitoring collector rejected log");
  } catch {
    console.error(JSON.stringify({ event: "monitoring_export_failed" }));
  }
}

// Keeps a copy in the database so admins can see which real users hit which
// failures. Best effort: a database outage must not hide the original error.
async function recordForAdmins(event: string, route?: string, method?: string, userId?: string) {
  if (!process.env.DATABASE_URL) return;
  try {
    const { db } = await import("./db");
    await db.errorEvent.create({ data: { event, route, method, userId: userId && /^[\w-]{1,64}$/.test(userId) ? userId : undefined } });
  } catch {
    console.error(JSON.stringify({ event: "error_record_failed" }));
  }
}
