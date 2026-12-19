interface TallyVoucher {
  date: string;
  voucherType: "Purchase" | "Sales" | "Payment" | "Receipt";
  partyName: string;
  amount: number;
  ledgerEntries: { ledger: string; amount: number; isDr: boolean }[];
  narration: string;
  invoiceNumber?: string;
  gstin?: string;
}

export function generateTallyXML(vouchers: TallyVoucher[]): string {
  const voucherXML = vouchers.map((v) => {
    const entries = v.ledgerEntries.map((e) => `
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${escapeXML(e.ledger)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>${e.isDr ? "Yes" : "No"}</ISDEEMEDPOSITIVE>
          <AMOUNT>${e.isDr ? -e.amount : e.amount}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>`).join("");

    return `
    <VOUCHER VCHTYPE="${v.voucherType}" ACTION="Create">
      <DATE>${v.date.replace(/-/g, "")}</DATE>
      <VOUCHERTYPENAME>${v.voucherType}</VOUCHERTYPENAME>
      <PARTYLEDGERNAME>${escapeXML(v.partyName)}</PARTYLEDGERNAME>
      <VOUCHERNUMBER>${v.invoiceNumber || ""}</VOUCHERNUMBER>
      <NARRATION>${escapeXML(v.narration)}</NARRATION>
      <EFFECTIVEDATE>${v.date.replace(/-/g, "")}</EFFECTIVEDATE>${entries}
    </VOUCHER>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">${voucherXML}
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export function transactionToTallyVoucher(txn: {
  invoiceDate: string;
  sellerName: string;
  invoiceNumber: string;
  grandTotal: number;
  subtotal: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  category: string;
  transactionDirection: string;
  sellerGstin?: string;
}): TallyVoucher {
  const isExpense = txn.transactionDirection === "EXPENSE";
  const entries: TallyVoucher["ledgerEntries"] = [];

  if (isExpense) {
    entries.push({ ledger: mapCategoryToLedger(txn.category), amount: txn.subtotal, isDr: true });
    if (txn.totalCgst) entries.push({ ledger: "CGST Input", amount: txn.totalCgst, isDr: true });
    if (txn.totalSgst) entries.push({ ledger: "SGST Input", amount: txn.totalSgst, isDr: true });
    if (txn.totalIgst) entries.push({ ledger: "IGST Input", amount: txn.totalIgst, isDr: true });
    entries.push({ ledger: txn.sellerName || "Sundry Creditors", amount: txn.grandTotal, isDr: false });
  } else {
    entries.push({ ledger: txn.sellerName || "Sundry Debtors", amount: txn.grandTotal, isDr: true });
    entries.push({ ledger: "Sales", amount: txn.subtotal, isDr: false });
    if (txn.totalCgst) entries.push({ ledger: "CGST Output", amount: txn.totalCgst, isDr: false });
    if (txn.totalSgst) entries.push({ ledger: "SGST Output", amount: txn.totalSgst, isDr: false });
    if (txn.totalIgst) entries.push({ ledger: "IGST Output", amount: txn.totalIgst, isDr: false });
  }

  return {
    date: txn.invoiceDate,
    voucherType: isExpense ? "Purchase" : "Sales",
    partyName: txn.sellerName,
    amount: txn.grandTotal,
    ledgerEntries: entries,
    narration: `${txn.invoiceNumber} - ${txn.category}`,
    invoiceNumber: txn.invoiceNumber,
    gstin: txn.sellerGstin,
  };
}

function mapCategoryToLedger(category: string): string {
  const map: Record<string, string> = {
    office_supplies: "Office Expenses", travel: "Travelling Expenses", software: "Computer Expenses",
    professional_services: "Professional Fees", utilities: "Electricity & Water", rent: "Rent",
    raw_materials: "Purchase of Raw Materials", advertising: "Advertisement Expenses",
    food_entertainment: "Staff Welfare", maintenance: "Repairs & Maintenance",
    logistics: "Freight & Cartage", bank_charges: "Bank Charges",
  };
  return map[category] || "General Expenses";
}

function escapeXML(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
