/**
 * India-specific validation utilities for GST compliance
 */

// PAN format: 3 letters + entity type + 1 letter + 4 digits + 1 letter
const PAN_REGEX = /^[A-Z]{3}[ABCFGHLJPTF][A-Z]\d{4}[A-Z]$/;

// GSTIN: 2-digit state + 10-char PAN + entity number + Z + checksum
const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z][ZS][A-Z\d]$/;

export function validatePAN(pan: string): boolean {
  return PAN_REGEX.test(pan);
}

export function validateGSTIN(gstin: string): { valid: boolean; stateCode: string | null; pan: string | null } {
  if (!gstin || gstin.length !== 15) {
    return { valid: false, stateCode: null, pan: null };
  }

  const formatValid = GSTIN_REGEX.test(gstin);
  const stateCode = gstin.substring(0, 2);
  const pan = gstin.substring(2, 12);

  const checksumValid = formatValid && verifyGSTINChecksum(gstin);

  return {
    valid: formatValid && checksumValid,
    stateCode,
    pan,
  };
}

export function validateIFSC(ifsc: string): boolean {
  // Format: 4 letters (bank) + 0 + 6 alphanumeric (branch)
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc);
}

export function crossCheckAmounts(
  lineItems: Array<{ taxable_value?: number | null; cgst_amount?: number | null; sgst_amount?: number | null; igst_amount?: number | null; cess_amount?: number | null }>,
  reportedTotal: number | null
): { calculated: number; matches: boolean } {
  const calculated = lineItems.reduce((sum, item) => {
    const taxable = item.taxable_value || 0;
    const cgst = item.cgst_amount || 0;
    const sgst = item.sgst_amount || 0;
    const igst = item.igst_amount || 0;
    const cess = item.cess_amount || 0;
    return sum + taxable + cgst + sgst + igst + cess;
  }, 0);

  const matches = reportedTotal !== null ? Math.abs(calculated - reportedTotal) <= 1 : false;
  return { calculated, matches };
}

const GSTIN_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function verifyGSTINChecksum(gstin: string): boolean {
  let sum = 0;
  let factor = 2;
  for (let index = 13; index >= 0; index--) {
    const product = GSTIN_ALPHABET.indexOf(gstin[index]) * factor;
    sum += Math.floor(product / 36) + product % 36;
    factor = 3 - factor;
  }
  return gstin[14] === GSTIN_ALPHABET[(36 - sum % 36) % 36];
}

// Indian state codes mapping
export const STATE_CODES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab",
  "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
  "13": "Nagaland", "14": "Manipur", "15": "Mizoram",
  "16": "Tripura", "17": "Meghalaya", "18": "Assam",
  "19": "West Bengal", "20": "Jharkhand", "21": "Odisha",
  "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "25": "Dadra & Nagar Haveli", "26": "Daman & Diu", "27": "Maharashtra",
  "28": "Andhra Pradesh", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman & Nicobar", "36": "Telangana",
  "37": "Andhra Pradesh (New)", "38": "Ladakh",
};

export function isGstStateCode(code: string | null | undefined) {
  return !!code && (Object.hasOwn(STATE_CODES, code) || code === "96" || code === "97");
}

export function stateCodeFromGstin(gstin: string | null | undefined) {
  const code = gstin?.trim().slice(0, 2);
  return isGstStateCode(code) ? code! : null;
}
