// Read-only configuration checks. Never print values, send requests or open a DB connection.
import { getLegalOperator } from "../src/lib/legal.ts";
import { getSupportContact } from "../src/lib/support.ts";
import { getInvoiceContext } from "../src/lib/billing-invoices.ts";
import { getCheckoutConfig } from "../src/lib/razorpay.ts";
import { isAIProcessingEnabled, sharedProviders } from "../src/lib/ai-provider.ts";
import { aiCatalog, isProvider } from "../src/lib/ai-catalog.ts";
import { keyStorageReady } from "../src/lib/ai-keys.ts";

const env = process.env;
const present = (...names) => names.every((name) => !!env[name]?.trim());
const support = getSupportContact();
const email = (value) => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const operator = getLegalOperator();
const checks = [
  ["Database configured", present("DATABASE_URL")],
  ["Production sign-in, no dev bypass or manual approval", env.DISABLE_AUTH !== "true" && env.SIGNUP_REQUIRES_APPROVAL !== "true" && !env.FIREBASE_AUTH_EMULATOR_HOST],
  ["Public HTTPS URL", /^https:\/\/[^/]+\/?$/.test(env.NEXT_PUBLIC_APP_URL ?? "")],
  ["Firebase sign-in", present("FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY",
    "NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    "NEXT_PUBLIC_FIREBASE_APP_ID") && env.FIREBASE_PROJECT_ID === env.NEXT_PUBLIC_FIREBASE_PROJECT_ID],
  ["Document bucket configured", present("FIREBASE_STORAGE_BUCKET")],
  ["Approved AI providers", (env.AI_PROVIDERS ?? "groq").split(",").every((p) => isProvider(p.trim().toLowerCase()))],
  ["Shared AI with image support", sharedProviders().some((p) => aiCatalog[p].vision)],
  ["AI processing enabled", isAIProcessingEnabled()],
  ["Encrypted personal AI key storage", keyStorageReady()],
  ["Shared monthly allowance", /^[1-9]\d{0,6}$/.test(env.AI_SHARED_MONTHLY_LIMIT?.trim() || "50")],
  ["Legal operator and grievance contact", operator && email(operator.email) && email(operator.grievanceOfficer.email)],
  ["Public support", email(support.email) || !!support.whatsapp],
  ["GST issuer", !!getInvoiceContext({ name: "Validation only", address: "Validation only", stateCode: "27", gstin: null })],
  ["Live Razorpay checkout, plan and webhook", !!getCheckoutConfig() && env.RAZORPAY_KEY_ID?.startsWith("rzp_live_") && !env.RAZORPAY_LOCAL_API_PORT],
];
for (const [label, ok] of checks) console.log(`${ok ? "OK" : "BLOCKED"}: ${label}`);
if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
console.log("Configuration only. Rotation, service access, real invoice accuracy, filing acceptance and recovery drills require separate verification.");
