import { spawn } from "node:child_process";

const database = new URL(process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:55439/go2gst_test");
if (!["127.0.0.1", "localhost"].includes(database.hostname) || database.pathname !== "/go2gst_test") {
  throw new Error("Local mode requires a loopback PostgreSQL database named go2gst_test");
}
const port = process.env.GO2GST_LOCAL_PORT || "3200";
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error("Invalid local port");

const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", port], {
  env: {
    ...process.env,
    NODE_ENV: "development",
    DATABASE_URL: database.href,
    DISABLE_AUTH: "true",
    AI_PROCESSING_ENABLED: "false",
    FIREBASE_STORAGE_BUCKET: "",
    TELEGRAM_BOT_TOKEN: "",
    TELEGRAM_WEBHOOK_SECRET: "",
    CRON_SECRET: "",
    RAZORPAY_ENABLE_CHECKOUT: "false",
    GO2GST_LEGAL: process.env.GO2GST_LEGAL || JSON.stringify({
      entity: "Go2GST local operator",
      address: "Local development",
      email: "support@localhost",
      grievanceOfficer: { name: "Local grievance officer", email: "support@localhost" },
    }),
    GO2GST_SUPPORT_EMAIL: process.env.GO2GST_SUPPORT_EMAIL || "support@localhost",
    RAZORPAY_WEBHOOK_SECRET: "",
    OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "",
  },
  stdio: "inherit",
  windowsHide: true,
});
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
