/**
 * Bulk Import Parser — Tally XML, CSV, Excel, GSTR JSON
 * Converts any accounting export into our Transaction schema.
 */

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

// ─── CSV Parser ──────────────────────────────────────────────────────────────

export function parseCSV(content: string): ImportResult {
  const lines = content.trim().split("\n");
  if (lines.length < 2) return { success: false, transactions: [], errors: ["File is empty or has no data rows"], format: "csv" };

  const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/['"]/g, ""));
  const transactions: ImportedTransaction[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    try {
      const values = lines[i].split(",").map(v => v.trim().replace(/['"]/g, ""));
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => { row[h] = values[idx] || ""; });

      const amount = parseFloat(row.amount || row.debit || row.credit || row.total || row.value || "0") || 0;
      if (amount === 0) continue;

      transactions.push({
        invoiceNumber: row.invoice || row["invoice no"] || row["invoice number"] || row.voucher || null,
        invoiceDate: row.date || row["invoice date"] || row["txn date"] || null,
        sellerName: row.party || row.vendor || row["seller name"] || row.name || row.particular || null,
        sellerGstin: row.gstin || row["seller gstin"] || row["party gstin"] || null,
        buyerName: row.buyer || row["buyer name"] || null,
        buyerGstin: row["buyer gstin"] || null,
        description: row.narration || row.description || row.particular || row.remarks || null,
        amount: Math.abs(amount),
        cgst: parseFloat(row.cgst || "0") || 0,
        sgst: parseFloat(row.sgst || "0") || 0,
        igst: parseFloat(row.igst || "0") || 0,
        totalTax: (parseFloat(row.cgst || "0") || 0) + (parseFloat(row.sgst || "0") || 0) + (parseFloat(row.igst || "0") || 0) || parseFloat(row.tax || row["gst amount"] || "0") || 0,
        grandTotal: parseFloat(row.total || row["grand total"] || row["gross amount"] || "0") || Math.abs(amount),
        category: row.category || row.group || row["ledger group"] || null,
        direction: (row.type === "income" || row.type === "sales" || parseFloat(row.credit || "0") > 0) ? "INCOME" : "EXPENSE",
        hsnCode: row.hsn || row["hsn code"] || row["hsn/sac"] || null,
      });
    } catch (e) {
      errors.push(`Row ${i + 1}: parse error`);
    }
  }

  return { success: transactions.length > 0, transactions, errors, format: "csv" };
}

// ─── Tally XML Parser ────────────────────────────────────────────────────────

export function parseTallyXML(content: string): ImportResult {
  const transactions: ImportedTransaction[] = [];
  const errors: string[] = [];

  // Extract vouchers from Tally XML (Day Book format)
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
      const narration = getTag("NARRATION");
      const voucherNumber = getTag("VOUCHERNUMBER");
      const voucherType = (getTag("VOUCHERTYPENAME") || "").toLowerCase();

      // Get amounts from ALLLEDGERENTRIES
      const amountRegex = /<AMOUNT[^>]*>([^<]*)<\/AMOUNT>/gi;
      let totalAmount = 0;
      let amountMatch;
      while ((amountMatch = amountRegex.exec(voucher)) !== null) {
        const val = parseFloat(amountMatch[1]) || 0;
        if (val < 0) totalAmount += Math.abs(val); // Tally uses negative for debits
      }

      if (totalAmount === 0) continue;

      // Extract GST from ledger entries
      let cgst = 0, sgst = 0, igst = 0;
      const ledgerRegex = /<LEDGERNAME[^>]*>([^<]*)<\/LEDGERNAME>/gi;
      let ledgerMatch;
      while ((ledgerMatch = ledgerRegex.exec(voucher)) !== null) {
        const name = ledgerMatch[1].toLowerCase();
        if (name.includes("cgst") || name.includes("central tax")) {
          const amt = voucher.match(new RegExp(`${ledgerMatch[0]}[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"));
          if (amt) cgst += Math.abs(parseFloat(amt[1]) || 0);
        }
        if (name.includes("sgst") || name.includes("state tax")) {
          const amt = voucher.match(new RegExp(`${ledgerMatch[0]}[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"));
          if (amt) sgst += Math.abs(parseFloat(amt[1]) || 0);
        }
        if (name.includes("igst") || name.includes("integrated tax")) {
          const amt = voucher.match(new RegExp(`${ledgerMatch[0]}[\\s\\S]*?<AMOUNT[^>]*>([^<]*)<\\/AMOUNT>`, "i"));
          if (amt) igst += Math.abs(parseFloat(amt[1]) || 0);
        }
      }

      const direction = (voucherType.includes("sales") || voucherType.includes("receipt")) ? "INCOME" as const : "EXPENSE" as const;

      transactions.push({
        invoiceNumber: voucherNumber,
        invoiceDate: date ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : null,
        sellerName: direction === "EXPENSE" ? partyName : null,
        sellerGstin: null,
        buyerName: direction === "INCOME" ? partyName : null,
        buyerGstin: null,
        description: narration,
        amount: totalAmount - cgst - sgst - igst,
        cgst, sgst, igst,
        totalTax: cgst + sgst + igst,
        grandTotal: totalAmount,
        category: voucherType || null,
        direction,
        hsnCode: null,
      });
    } catch (e) {
      errors.push(`Voucher parse error`);
    }
  }

  return { success: transactions.length > 0, transactions, errors, format: "tally_xml" };
}

// ─── GSTR JSON Parser (2B/1 from GST Portal) ────────────────────────────────

export function parseGSTRJSON(content: string): ImportResult {
  const transactions: ImportedTransaction[] = [];
  const errors: string[] = [];

  try {
    const data = JSON.parse(content);

    // GSTR-2B format
    const b2b = data.docdata?.b2b || data.b2b || [];
    for (const supplier of b2b) {
      const gstin = supplier.ctin || supplier.gstin;
      const name = supplier.trdnm || supplier.supplier_name || gstin;

      for (const inv of supplier.inv || supplier.invoices || []) {
        const items = inv.items || inv.itms || [];
        let cgst = 0, sgst = 0, igst = 0, taxable = 0;

        for (const item of items) {
          const det = item.itm_det || item;
          taxable += det.txval || det.taxable_value || 0;
          cgst += det.camt || det.cgst || 0;
          sgst += det.samt || det.sgst || 0;
          igst += det.iamt || det.igst || 0;
        }

        transactions.push({
          invoiceNumber: inv.inum || inv.invoice_number || null,
          invoiceDate: inv.dt || inv.invoice_date || null,
          sellerName: name,
          sellerGstin: gstin,
          buyerName: null,
          buyerGstin: null,
          description: null,
          amount: taxable,
          cgst, sgst, igst,
          totalTax: cgst + sgst + igst,
          grandTotal: taxable + cgst + sgst + igst,
          category: null,
          direction: "EXPENSE",
          hsnCode: null,
        });
      }
    }
  } catch (e) {
    errors.push("Invalid JSON format");
  }

  return { success: transactions.length > 0, transactions, errors, format: "gstr_json" };
}

// ─── Auto-detect and parse ───────────────────────────────────────────────────

export function parseImportFile(content: string, fileName: string): ImportResult {
  const ext = fileName.toLowerCase().split(".").pop();

  if (ext === "json") return parseGSTRJSON(content);
  if (ext === "xml" || content.trim().startsWith("<")) return parseTallyXML(content);
  return parseCSV(content); // Default: CSV
}
