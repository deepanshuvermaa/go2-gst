/**
 * GSTR-3B Summary Calculator
 * Computes: 3.1 Output Tax, 4A ITC Available, 4B ITC Reversed, Net Payable
 */

interface TaxTransaction {
  documentType: string;
  supplyType: string | null;
  reverseCharge: boolean;
  totalCgst: number | null;
  totalSgst: number | null;
  totalIgst: number | null;
  totalCess: number | null;
  subtotal: number | null;
  itcEligible: boolean | null;
  itcType: string | null;
  itcBlockedReason: string | null;
  transactionDirection: string;
}

interface TaxComponent {
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
}

interface GSTR3BSummary {
  // 3.1 - Outward supplies
  outputTax: {
    taxableValue: number;
    interState: TaxComponent;
    intraState: TaxComponent;
    total: TaxComponent;
  };
  // 3.2 - Inter-state supplies to unregistered
  interStateUnregistered: { pos: string; taxableValue: number; igst: number }[];
  // 4A - ITC Available
  itcAvailable: {
    inputs: TaxComponent;
    capitalGoods: TaxComponent;
    inputServices: TaxComponent;
    total: TaxComponent;
  };
  // 4B - ITC Reversed
  itcReversed: TaxComponent;
  // 4C - Net ITC
  netITC: TaxComponent;
  // 3.1(d) - Inward supplies under reverse charge; paid in cash, never from ITC
  reverseChargeTax: TaxComponent;
  // 5 - Net tax payable
  netPayable: TaxComponent;
  // 5.1 - Interest/penalty
  interest: TaxComponent;
}

export function computeGSTR3B(
  salesTransactions: TaxTransaction[],
  purchaseTransactions: TaxTransaction[],
  creditCandidates: TaxTransaction[] = purchaseTransactions
): GSTR3BSummary {
  // 3.1 - Output tax from sales
  // Under reverse charge the recipient pays the tax, so it is not our output tax.
  const sales = salesTransactions.filter((t) => t.transactionDirection === "INCOME" && !t.reverseCharge);
  const outputTax = computeOutputTax(sales);

  const purchases = purchaseTransactions.filter((t) => t.transactionDirection === "EXPENSE");
  // Matching restricts the credit side only. It must never remove a cash liability.
  const candidates = creditCandidates.filter((t) => t.transactionDirection === "EXPENSE");
  const eligible = candidates.filter((t) => t.itcEligible && !t.itcBlockedReason);
  const blocked = candidates.filter((t) => t.itcBlockedReason?.startsWith("Blocked under Section 17(5):"));
  // The captured-document estimate includes section 17(5) amounts in gross
  // credit and reverses them once. Portal reconciliation is still required.
  const itcAvailable = computeITC([...eligible, ...blocked]);
  const itcReversed = sumTax(blocked);

  // 4C - Net ITC
  const netITC = sumTax(eligible);

  const reverseChargeTax = sumTax(purchases.filter((t) => t.reverseCharge));

  // 5 - Cash payable: output tax set off against ITC, plus reverse-charge tax.
  const setOff = utiliseCredit(outputTax.total, netITC);
  const netPayable: TaxComponent = {
    cgst: setOff.cgst + reverseChargeTax.cgst,
    sgst: setOff.sgst + reverseChargeTax.sgst,
    igst: setOff.igst + reverseChargeTax.igst,
    cess: setOff.cess + reverseChargeTax.cess,
  };

  return {
    outputTax,
    interStateUnregistered: [],
    itcAvailable,
    itcReversed,
    netITC,
    reverseChargeTax,
    netPayable,
    interest: { cgst: 0, sgst: 0, igst: 0, cess: 0 },
  };
}

function computeOutputTax(txns: TaxTransaction[]) {
  const interState = txns.filter((t) => t.supplyType === "INTER_STATE");
  const intraState = txns.filter((t) => t.supplyType === "INTRA_STATE");

  const interTax = sumTax(interState);
  const intraTax = sumTax(intraState);

  return {
    taxableValue: txns.reduce((s, t) => s + noteSign(t) * Math.abs(t.subtotal || 0), 0),
    interState: interTax,
    intraState: intraTax,
    total: sumTax(txns),
  };
}

function computeITC(txns: TaxTransaction[]) {
  const inputs = txns.filter((t) => t.itcType === "inputs");
  const capital = txns.filter((t) => t.itcType === "capital_goods");
  const services = txns.filter((t) => t.itcType === "input_services");

  const inputsTax = sumTax(inputs);
  const capitalTax = sumTax(capital);
  const servicesTax = sumTax(services);

  return {
    inputs: inputsTax,
    capitalGoods: capitalTax,
    inputServices: servicesTax,
    total: sumTax(txns),
  };
}

function sumTax(txns: TaxTransaction[]): TaxComponent {
  return txns.reduce(
    (acc, t) => ({
      cgst: acc.cgst + noteSign(t) * Math.abs(t.totalCgst || 0),
      sgst: acc.sgst + noteSign(t) * Math.abs(t.totalSgst || 0),
      igst: acc.igst + noteSign(t) * Math.abs(t.totalIgst || 0),
      cess: acc.cess + noteSign(t) * Math.abs(t.totalCess || 0),
    }),
    { cgst: 0, sgst: 0, igst: 0, cess: 0 }
  );
}

// Credit notes reduce the tax of the period they are issued in.
function noteSign(t: TaxTransaction) {
  return t.documentType === "CREDIT_NOTE" ? -1 : 1;
}

/**
 * Cash left to pay after ITC, following sections 49/49A/49B and rule 88A: IGST
 * credit goes first to IGST, then to CGST and SGST shortfalls; CGST and SGST
 * credit go to their own head, then to IGST. CGST never offsets SGST. Cess
 * credit offsets cess only.
 */
function utiliseCredit(liability: TaxComponent, credit: TaxComponent): TaxComponent {
  const due = { ...liability };
  const itc = { cgst: Math.max(0, credit.cgst), sgst: Math.max(0, credit.sgst), igst: Math.max(0, credit.igst) };
  const use = (head: "cgst" | "sgst" | "igst", from: "cgst" | "sgst" | "igst", limit = Infinity) => {
    const amount = Math.max(0, Math.min(due[head], itc[from], limit));
    due[head] -= amount;
    itc[from] -= amount;
  };
  use("igst", "igst");
  // Spend IGST credit where the head's own credit cannot cover it, then anywhere.
  use("cgst", "igst", Math.max(0, due.cgst - itc.cgst));
  use("sgst", "igst", Math.max(0, due.sgst - itc.sgst));
  use("cgst", "igst");
  use("sgst", "igst");
  use("cgst", "cgst");
  use("sgst", "sgst");
  use("igst", "cgst");
  use("igst", "sgst");
  return {
    cgst: Math.max(0, due.cgst), sgst: Math.max(0, due.sgst), igst: Math.max(0, due.igst),
    cess: Math.max(0, liability.cess - Math.max(0, credit.cess)),
  };
}
