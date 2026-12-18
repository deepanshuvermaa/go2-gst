export const CURRENT_GST_RATES = [0, 5, 18, 40] as const;
export const RETIRED_GST_RATES = [12, 28] as const;

export function gstRateWarning(rate: number) {
  if (!Number.isFinite(rate) || rate < 0) return "Enter a GST rate.";
  if ((RETIRED_GST_RATES as readonly number[]).includes(rate)) {
    return `${rate}% was withdrawn on 22 September 2025. Use 5%, 18% or 40%, unless this is an older bill you are correcting.`;
  }
  if (!(CURRENT_GST_RATES as readonly number[]).includes(rate) && rate !== 0.25 && rate !== 3) {
    return `${rate}% is not a current GST rate. Current rates are 0%, 5%, 18% and 40%.`;
  }
  return null;
}

export function parseGstRate(value: unknown, fallback = 18) {
  if (value === "" || value == null) return fallback;
  const rate = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(rate) ? rate : fallback;
}
