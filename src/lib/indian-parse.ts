// Manual and CSV entries must distinguish malformed input from a genuine zero.
export function readDecimal(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const raw = value.trim().replace(/^₹\s*/, "");
  if (!/^-?(?:(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
  const n = Number(raw.replaceAll(",", ""));
  return Number.isFinite(n) ? n : null;
}

export function parseIndianAmount(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value !== "string") return 0;
  const cleaned = value.replace(/[₹,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!cleaned) return 0;
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : 0;
}

export function parseIndianDate(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== "string") return null;
  const source = value.trim();
  if (!source) return null;
  if (/^\d{8}$/.test(source)) {
    return validIso(`${source.slice(0, 4)}-${source.slice(4, 6)}-${source.slice(6, 8)}`);
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(source);
  if (iso) return validIso(`${iso[1]}-${iso[2]}-${iso[3]}`);
  const indian = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(source);
  if (!indian) return null;
  const day = indian[1].padStart(2, "0");
  const month = indian[2].padStart(2, "0");
  const year = indian[3].length === 2 ? `20${indian[3]}` : indian[3];
  return validIso(`${year}-${month}-${day}`);
}

function validIso(iso: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

export function looksLikeBankCsv(headers: string[]) {
  const set = new Set(headers);
  return (set.has("debit") || set.has("withdrawal")) && (set.has("credit") || set.has("deposit")) && (set.has("balance") || set.has("closing balance"));
}
