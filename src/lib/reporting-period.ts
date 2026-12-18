export function filingYears(now = new Date()) {
  const end = Math.max(now.getFullYear() + 1, 2027);
  return Array.from({ length: end - 2023 }, (_, i) => 2024 + i);
}

export function currentIndianMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit",
  }).formatToParts(now);
  return `${parts.find(({ type }) => type === "year")!.value}-${parts.find(({ type }) => type === "month")!.value}`;
}

export function monthRange(month: unknown, year: unknown) {
  if (typeof month !== "number" || !Number.isInteger(month) || month < 1 || month > 12 ||
      typeof year !== "number" || !Number.isInteger(year) || year < 1900 || year > 2100) return null;

  return { gte: new Date(Date.UTC(year, month - 1, 1)), lt: new Date(Date.UTC(year, month, 1)) };
}

export function parseReportingMonth(period: unknown) {
  if (typeof period !== "string" || !/^\d{4}-\d{2}$/.test(period)) return null;
  const [year, month] = period.split("-").map(Number);
  const invoiceDate = monthRange(month, year);
  return invoiceDate && { period, month, year, invoiceDate };
}
