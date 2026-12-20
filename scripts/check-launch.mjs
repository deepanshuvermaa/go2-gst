// Offline by default. --verify-services additionally checks read-only provider metadata.
import { getLegalOperator } from "../src/lib/legal.ts";
import { getSupportContact } from "../src/lib/support.ts";
import { getInvoiceContext } from "../src/lib/billing-invoices.ts";
import { getCheckoutConfig, verifyMonthlyPlan } from "../src/lib/razorpay.ts";
import { isAIProcessingEnabled, sharedProviders } from "../src/lib/ai-provider.ts";
import { aiCatalog, isProvider } from "../src/lib/ai-catalog.ts";
import { keyStorageReady } from "../src/lib/ai-keys.ts";
import { sharedCeiling, plans } from "../src/lib/pricing.ts";

const flags = process.argv.slice(2);
if (flags.some(flag => !["--pilot", "--verify-services"].includes(flag))) throw new Error("Use --pilot or --verify-services");
const pilot = flags.includes("--pilot");
const env = process.env;
const present = (...names) => names.every((name) => !!env[name]?.trim());
const support = getSupportContact();
const email = (value) => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const operator = getLegalOperator();
const checks = [
  ["Database configured", present("DATABASE_URL")],
  ["Production sign-in, no dev bypass or emulator", env.DISABLE_AUTH !== "true" && !env.FIREBASE_AUTH_EMULATOR_HOST],
  ["Signup policy", pilot ? env.SIGNUP_REQUIRES_APPROVAL === "true" && present("SUPERADMIN_PHONES") : env.SIGNUP_REQUIRES_APPROVAL !== "true"],
  ["Public HTTPS URL", /^https:\/\/[^/]+\/?$/.test(env.NEXT_PUBLIC_APP_URL ?? "")],
  ["Firebase sign-in", present("FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY",
    "NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    "NEXT_PUBLIC_FIREBASE_APP_ID") && env.FIREBASE_PROJECT_ID === env.NEXT_PUBLIC_FIREBASE_PROJECT_ID],
  ["Document storage ready", present("DATABASE_URL")],
  ["Recognized AI provider names", (env.AI_PROVIDERS ?? "groq").split(",").every((p) => isProvider(p.trim().toLowerCase()))],
  ["Shared AI with image support", sharedProviders().some((p) => aiCatalog[p].vision)],
  ["AI processing enabled", isAIProcessingEnabled()],
  ["Encrypted personal AI key storage", keyStorageReady()],
  ["Shared allowance covers advertised limits", sharedCeiling() >= (pilot ? plans.trial.requests : plans.pro.requests)],
  ["Legal operator and grievance contact", operator && email(operator.email) && email(operator.grievanceOfficer.email)],
  ["Public support", email(support.email) || !!support.whatsapp],
];
const checkout = getCheckoutConfig();
if (pilot) checks.push(["Pilot checkout disabled", env.RAZORPAY_ENABLE_CHECKOUT !== "true"]);
else checks.push(
  ["GST issuer", !!getInvoiceContext({ name: "Validation only", address: "Validation only", stateCode: "27", gstin: null })],
  ["Live Razorpay checkout, plan and webhook", !!checkout && env.RAZORPAY_KEY_ID?.startsWith("rzp_live_") && !env.RAZORPAY_LOCAL_API_PORT],
);
if (flags.includes("--verify-services")) {
  const { db } = await import("../src/lib/db.ts");
  try {
    const catalog = await db.plan.findMany({ where: { id: { in: ["free", "pro"] } } });
    checks.push(["Database price and limits match", catalog.length === 2 && catalog.every(row =>
      row.captureLimit === plans[row.id].captures && row.aiRequestLimit === plans[row.id].requests &&
      row.monthlyPricePaise === (plans[row.id].monthlyPricePaise ?? 0))]);
    checks.push(["No legacy public document references", await db.transaction.count({ where: { imageUrl: { startsWith: "http" } } }) === 0]);
    if (!env.FIREBASE_STORAGE_BUCKET?.trim()) {
      checks.push(["Database document storage", await db.storedDocument.count().then(() => true, () => false)]);
    }
  } catch {
    checks.push(["Database verification", false]);
  } finally {
    await db.$disconnect();
  }
  if (env.FIREBASE_STORAGE_BUCKET?.trim()) {
    const { privateDocumentBucket } = await import("../src/lib/storage.ts");
    checks.push(["Bucket access and privacy controls", await privateDocumentBucket().then(() => true, () => false)]);
  }
  if (!pilot && checkout && !env.RAZORPAY_LOCAL_API_PORT) {
    checks.push(["Razorpay INR monthly amount", await verifyMonthlyPlan(checkout, plans.pro.monthlyPricePaise).then(() => true, () => false)]);
  }
}
for (const [label, ok] of checks) console.log(`${ok ? "OK" : "BLOCKED"}: ${label}`);
if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
console.log("Still verify real sign-in, uploads, AI accuracy, filing acceptance, alerts, scheduled deletion, billing and recovery separately.");
