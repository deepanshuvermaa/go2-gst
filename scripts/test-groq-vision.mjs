// Explicit, opt-in live test. Pin a single provider and key; never use fallback here.
import { config } from "dotenv";
import sharp from "sharp";
import { aiCatalog, isProvider } from "../src/lib/ai-catalog.ts";

const local = {};
config({ path: ".env", processEnv: local, quiet: true });
const provider = process.argv[2] || "groq";
if (!isProvider(provider) || !aiCatalog[provider].vision) {
  console.error("Select one vision provider: groq, gemini, nvidia or openrouter.");
  process.exit(1);
}
const prefix = provider.toUpperCase();
const key = (local[`${prefix}_TEST_API_KEY`] || local[`${prefix}_API_KEY`])?.trim();
if (!key || /[,\s]/.test(key)) {
  console.error(`Live test not run: set one new ${prefix}_TEST_API_KEY in .env. Lists are not used.`);
  process.exit(1);
}
process.env.AI_PROVIDERS = provider;
process.env[`${prefix}_API_KEY`] = key;
delete process.env[`${prefix}_API_KEYS`];
process.env.AI_PROCESSING_ENABLED = "true";
process.env[`${prefix}_VISION_MODEL`] = local[`${prefix}_VISION_MODEL`] || "";
const { aiProvider } = await import("../src/lib/ai-provider.ts");
const { extractInvoice } = await import("../src/lib/extraction-pipeline.ts");
const lines = [
  "TAX INVOICE", "Invoice No: SYN-4271", "Date: 18/11/2026",
  "Seller: Sample Stationery, Maharashtra", "Buyer: Demo Store, Karnataka",
  "Place of supply: Karnataka (29)", "Notebooks   HSN 4820   Qty 10   Rate INR 100",
  "Taxable value: INR 1000.00", "IGST 18%: INR 180.00", "Grand total: INR 1180.00",
];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="740">
  <rect width="100%" height="100%" fill="white"/>
  ${lines.map((s, i) => `<text font-family="sans-serif" font-size="34" x="38" y="${60 + i * 68}">${s}</text>`).join("")}
</svg>`;
const png = await sharp(Buffer.from(svg)).png().toBuffer();
try {
  const result = await extractInvoice([{ type: "image_url", image_url: { url: `data:image/png;base64,${png.toString("base64")}` } }], aiProvider.complete);
  const invoice = result.extraction;
  const checks = {
    classification: result.classification.document_type === "tax_invoice",
    number: invoice.invoice_number === "SYN-4271",
    date: invoice.invoice_date === "2026-11-18",
    hsn: String(invoice.line_items?.[0]?.hsn_code) === "4820",
    rate: invoice.line_items?.[0]?.gst_rate_percent === 18,
    taxable: invoice.totals?.subtotal === 1000,
    igst: invoice.totals?.total_igst === 180,
    total: invoice.totals?.grand_total === 1180,
    supply: result.decision.supply_type === "INTER_STATE",
  };
  const failed = Object.keys(checks).filter((name) => !checks[name]);
  if (failed.length) {
    console.error(`Synthetic invoice failed: ${failed.join(", ")}`);
    process.exitCode = 1;
  } else console.log(`${aiCatalog[provider].name} vision: all synthetic invoice fields passed.`);
} catch {
  console.error("Live extraction failed. Check model access, network and account configuration.");
  process.exitCode = 1;
}
