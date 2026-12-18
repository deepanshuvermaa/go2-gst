/**
 * Bulk Import Parser — Tally XML and accounting CSV.
 * Bank statements and GSTR-2B files are rejected here so they do not become bills.
 */

import { looksLikeBankCsv, parseIndianAmount, parseIndianDate } from "./indian-parse";

export interface ImportedTransaction {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  sellerName: string | null;
  sellerGstin: string | null;
  buyerName: string | null;
  buyerGstin: string | null;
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
      const values = splitCsvLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => { row[h] = values[idx] || ""; });

      const amount = Math.abs(parseIndianAmount(row.amount || row.debit || row.credit || row.total || row.value || "0"));
      if (amount === 0) {
        errors.push(`Row ${i + 1}: no amount`);
        continue;
      }
      const invoiceDate = parseIndianDate(row.date || row["invoice date"] || row["txn date"] || "");
      if ((row.date || row["invoice date"] || row["txn date"]) && !invoiceDate) {
        errors.push(`Row ${i + 1}: date could not be read`);
        continue;
      }

      const cgst = parseIndianAmount(row.cgst);
      const sgst = parseIndianAmount(row.sgst);
      const igst = parseIndianAmount(row.igst);
      transactions.push({
        invoiceNumber: row.invoice || row["invoice no"] || row["invoice number"] || row.voucher || null,
        invoiceDate,
        sellerName: row.party || row.vendor || row["seller name"] || row.name || row.particular || null,
        sellerGstin: row.gstin || row["seller gstin"] || row["party gstin"] || null,
        buyerName: row.buyer || row["buyer name"] || ((row.type === "income" || row.type === "sales" || row.type === "sale") ? (row.party || row.name || null) : null),
        buyerGstin: row["buyer gstin"] || ((row.type === "income" || row.type === "sales" || row.type === "sale") ? (row.gstin || row["party gstin"] || null) : null),
        description: row.narration || row.description || row.particular || row.remarks || null,
        amount,
        cgst, sgst, igst,
        totalTax: cgst + sgst + igst || parseIndianAmount(row.tax || row["gst amount"] || "0"),
        grandTotal: parseIndianAmount(row.total || row["grand total"] || row["gross amount"] || "0") || (amount + cgst + sgst + igst),
        category: row.category || row.group || row["ledger group"] || null,
        direction: (row.type === "income" || row.type === "sales" || row.type === "sale") ? "INCOME" : "EXPENSE",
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
  const voucherRegex = /<VOUCHER[^>]*>([\s\S]*?)<\/VOUCHER>/gi;
  let match;

  while ((match = voucherRegex.exec(content)) !== null) {
    try {
      const voucher = match[1];
      const getTag = (tag: string) => {
        const m = voucher.match(new RegExp(`<${tag}[^>]*>([^<]*)<\/${tag}>`, "i"));
        return m ? m[1].trim() : null;
      };

      const date = getTag("DATE");
      const partyName = getTag("PARTYLEDGERNAME") || getTag("PARTYNAME");
      const partyGstin = getTag("PARTYGSTIN") || getTag("GSTIN") || getTag("PARTYGSTINNUMBER");
      const narration = getTag("NARRATION");
      const voucherNumber = getTag("VOUCHERNUMBER");
      const voucherType = (getTag("VOUCHERTYPENAME") || "").toLowerCase();
      const hsnMatch = voucher.match(/<(?:GSTHSNNAME|HSNCODE|HSN)[^>]*>([^<]*)<\/(?:GSTHSNNAME|HSNCODE|HSN)>/i);
      const hsnCode = hsnMatch?.[1]?.replace(/\s/g, "") || null;
      if (voucherType.includes("receipt") || voucherType.includes("payment") || voucherType.includes("contra") || voucherType.includes("journal")) {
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

      const direction = voucherType.includes("sales") ? "INCOME" as const : "EXPENSE" as const;
      transactions.push({
        invoiceNumber: voucherNumber,
        invoiceDate: parseIndianDate(date),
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
