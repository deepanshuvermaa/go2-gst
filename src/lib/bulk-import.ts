/**
 * Bulk Import Parser — Tally XML and accounting CSV.
 * Bank statements and GSTR-2B files are rejected here so they do not become bills.
 */

import { looksLikeBankCsv, parseIndianAmount, parseIndianDate, readDecimal } from "./indian-parse";
import { isGstStateCode, STATE_CODES } from "./validate";

function parseState(value?: string | null) {
  if (!value) return null;
  const code = value.trim().padStart(2, "0");
  if (isGstStateCode(code)) return code;
  return Object.entries(STATE_CODES).find(([, name]) => name.toLowerCase() === value.trim().toLowerCase())?.[0] ?? null;
}

export interface ImportedTransaction {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  sellerName: string | null;
  sellerGstin: string | null;
  buyerName: string | null;
  buyerGstin: string | null;
  placeOfSupplyCode: string | null;
  description: string | null;
  amount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  grandTotal: number;
  category: string | null;
  direction: "INCOME" | "EXPENSE";
  hsnCode: string | null;
}

export interface ImportResult {
  success: boolean;
  transactions: ImportedTransaction[];
  errors: string[];
  format: string;
}

function splitCsvLine(line: string) {
  const values: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { current += '"'; i++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) {
      values.push(current.trim());
      current = "";
    } else current += char;
  }
  values.push(current.trim());
  return values;
}

export function parseCSV(content: string): ImportResult {
  const lines = content.trim().split(/\r?\n/);
  if (lines.length < 2) return { success: false, transactions: [], errors: ["File is empty or has no data rows"], format: "csv" };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/['"]/g, ""));
  if (looksLikeBankCsv(headers)) {
    return { success: false, transactions: [], errors: ["This looks like a bank statement. Upload it on Bank statements, not here."], format: "bank_csv" };
  }
  const transactions: ImportedTransaction[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    try {
      if (!lines[i].trim()) continue;
      const values = splitCsvLine(lines[i]);
      if (values.length !== headers.length) {
        errors.push(`Row ${i + 1}: check the column count and quote amounts containing commas`);
        continue;
      }
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => { row[h] = values[idx] || ""; });

      const type = (row.type || row.direction || row["voucher type"] || "").toLowerCase();
      const sale = ["income", "sales", "sale"].includes(type);
      if (!sale && !["", "expense", "expenses", "purchase", "purchases"].includes(type)) {
        errors.push(`Row ${i + 1}: expected Sale or Purchase, not another voucher type`);
        continue;
      }
      const invoiceDate = parseIndianDate(row.date || row["invoice date"] || row["txn date"] || "");
      if (!invoiceDate) {
        errors.push(`Row ${i + 1}: date could not be read`);
        continue;
      }

      const amountOf = (value: string) => value ? readDecimal(value) ?? NaN : 0;
      const cgst = amountOf(row.cgst);
      const sgst = amountOf(row.sgst);
      const igst = amountOf(row.igst);
      const totalTax = cgst + sgst + igst;
      const statedTax = row.tax || row["gst amount"];
      const gross = row.total || row["grand total"] || row["gross amount"];
      const base = row["taxable value"] || row.subtotal || row.amount || row.debit || row.credit || row.value;
      const amount = base ? amountOf(base) : amountOf(gross) - totalTax;
      const grandTotal = gross ? amountOf(gross) : amount + totalTax;
      if (![amount, grandTotal, totalTax, amountOf(statedTax)].every(Number.isFinite) ||
          amount <= 0 || [cgst, sgst, igst].some((n) => n < 0) || (igst && (cgst || sgst)) ||
          (statedTax && Math.abs(amountOf(statedTax) - totalTax) > 0.005) ||
          Math.abs(grandTotal - amount - totalTax) > 0.005) {
        errors.push(`Row ${i + 1}: check taxable amount, CGST, SGST, IGST and total. Enter tax in separate columns.`);
        continue;
      }
      const pos = row.pos || row["place of supply"] || row["place of supply code"] || row["buyer state code"];
      const placeOfSupplyCode = parseState(pos);
      if (pos && !placeOfSupplyCode) {
        errors.push(`Row ${i + 1}: enter a valid place of supply code`);
        continue;
      }
      const partyGstin = (row["party gstin"] || row.gstin || "").toUpperCase();
      transactions.push({
        invoiceNumber: row.invoice || row["invoice no"] || row["invoice number"] || row.voucher || null,
        invoiceDate,
        sellerName: sale ? null : row.party || row.vendor || row["seller name"] || row.name || row.particular || null,
        sellerGstin: sale ? null : row["seller gstin"]?.toUpperCase() || partyGstin || null,
        buyerName: sale ? row.buyer || row["buyer name"] || row.party || row.name || null : null,
        buyerGstin: sale ? row["buyer gstin"]?.toUpperCase() || partyGstin || null : null,
        placeOfSupplyCode,
        description: row.narration || row.description || row.particular || row.remarks || null,
        amount,
        cgst, sgst, igst,
        totalTax,
        grandTotal,
        category: row.category || row.group || row["ledger group"] || null,
        direction: sale ? "INCOME" : "EXPENSE",
        hsnCode: row.hsn || row["hsn code"] || row["hsn/sac"] || null,
      });
    } catch {
      errors.push(`Row ${i + 1}: parse error`);
    }
  }

  return { success: transactions.length > 0, transactions, errors, format: "csv" };
}

export function parseTallyXML(content: string): ImportResult {
  const transactions: ImportedTransaction[] = [];
  const errors: string[] = [];
  const voucherRegex = /<VOUCHER\b([^>]*)>([\s\S]*?)<\/VOUCHER>/gi;
  let match;

  while ((match = voucherRegex.exec(content)) !== null) {
    try {
      const voucher = match[2];
      const getTag = (tag: string) => {
        const m = voucher.match(new RegExp(`<${tag}[^>]*>([^<]*)<\/${tag}>`, "i"));
        return m ? m[1].trim() : null;
      };

      const date = getTag("DATE");
      const partyName = getTag("PARTYLEDGERNAME") || getTag("PARTYNAME");
      const partyGstin = getTag("PARTYGSTIN") || getTag("GSTIN") || getTag("PARTYGSTINNUMBER");
      const narration = getTag("NARRATION");
      const voucherNumber = getTag("VOUCHERNUMBER");
      const voucherType = (getTag("VOUCHERTYPENAME") || match[1].match(/\bVCHTYPE=["']([^"']+)/i)?.[1] || "").toLowerCase();
      const hsnMatch = voucher.match(/<(?:GSTHSNNAME|HSNCODE|HSN)[^>]*>([^<]*)<\/(?:GSTHSNNAME|HSNCODE|HSN)>/i);
      const hsnCode = hsnMatch?.[1]?.replace(/\s/g, "") || null;
      if (!/^(sales?|purchases?)\b/.test(voucherType) || /\b(order|return|cancelled)\b/.test(voucherType) || /^yes$/i.test(getTag("ISCANCELLED") || "")) {
        errors.push(`Voucher ${voucherNumber || "(unnumbered)"}: skipped non-invoice or cancelled voucher`);
        continue;
      }
      const invoiceDate = parseIndianDate(date);
      const pos = getTag("PLACEOFSUPPLY");
      const placeOfSupplyCode = parseState(pos);
      if (!invoiceDate || (pos && !placeOfSupplyCode)) {
        errors.push(`Voucher ${voucherNumber || "(unnumbered)"}: check date and place of supply`);
        continue;
      }

      const partyAmount = partyName
        ? voucher.match(new RegExp(`<LEDGERNAME[^>]*>${partyName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<\\/LEDGERNAME>[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"))
        : null;
      let totalAmount = partyAmount ? Math.abs(parseIndianAmount(partyAmount[1])) : 0;
      if (!totalAmount) {
        const amountRegex = /<AMOUNT[^>]*>([^<]*)<\/AMOUNT>/gi;
        let amountMatch;
        while ((amountMatch = amountRegex.exec(voucher)) !== null) {
          totalAmount = Math.max(totalAmount, Math.abs(parseIndianAmount(amountMatch[1])));
        }
      }
      if (totalAmount === 0) continue;

      let cgst = 0, sgst = 0, igst = 0;
      const ledgerRegex = /<LEDGERNAME[^>]*>([^<]*)<\/LEDGERNAME>/gi;
      let ledgerMatch;
      while ((ledgerMatch = ledgerRegex.exec(voucher)) !== null) {
        const name = ledgerMatch[1].toLowerCase();
        if (name.includes("cgst") || name.includes("central tax")) {
          const amt = voucher.match(new RegExp(`${ledgerMatch[0]}[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"));
          if (amt) cgst += Math.abs(parseIndianAmount(amt[1]));
        }
        if (name.includes("sgst") || name.includes("state tax")) {
          const amt = voucher.match(new RegExp(`${ledgerMatch[0]}[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"));
          if (amt) sgst += Math.abs(parseIndianAmount(amt[1]));
        }
        if (name.includes("igst") || name.includes("integrated tax")) {
          const amt = voucher.match(new RegExp(`${ledgerMatch[0]}[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"));
          if (amt) igst += Math.abs(parseIndianAmount(amt[1]));
        }
      }

      const direction = voucherType.startsWith("sale") ? "INCOME" as const : "EXPENSE" as const;
      transactions.push({
        invoiceNumber: voucherNumber,
        invoiceDate,
        placeOfSupplyCode,
        sellerName: direction === "EXPENSE" ? partyName : null,
        sellerGstin: direction === "EXPENSE" ? partyGstin : null,
        buyerName: direction === "INCOME" ? partyName : null,
        buyerGstin: direction === "INCOME" ? partyGstin : null,
        description: narration,
        amount: totalAmount - cgst - sgst - igst,
        cgst, sgst, igst,
        totalTax: cgst + sgst + igst,
        grandTotal: totalAmount,
        category: voucherType || null,
        direction,
        hsnCode,
      });
    } catch {
      errors.push("Voucher parse error");
    }
  }

  return { success: transactions.length > 0, transactions, errors, format: "tally_xml" };
}

export function parseImportFile(content: string, fileName: string): ImportResult {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "json") {
    try {
      const data = JSON.parse(content);
      if (data?.docdata || data?.b2b || data?.data?.docdata) {
        return { success: false, transactions: [], errors: ["GSTR-2B files belong on Find missing credit, not in your bill list."], format: "gstr_json" };
      }
    } catch {
      return { success: false, transactions: [], errors: ["Invalid JSON format"], format: "json" };
    }
    return { success: false, transactions: [], errors: ["JSON import is only for GSTR-2B on the matching page."], format: "json" };
  }
  if (ext === "xlsx" || ext === "xls") {
    return { success: false, transactions: [], errors: ["Excel files are not supported. Export a CSV or Tally XML instead."], format: "excel" };
  }
  if (ext === "xml" || content.trim().startsWith("<")) return parseTallyXML(content);
  return parseCSV(content);
}
