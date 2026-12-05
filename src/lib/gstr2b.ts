import { validateGSTIN } from "./validate";

export const MAX_RECON_ROWS = 10000;
export const statementPeriodPattern = /^(20\d{2})-(0[1-9]|1[0-2])$/;

export type TaxAmounts = { taxable: number; cgst: number; sgst: number; igst: number; cess: number };
export type ReconDocument = {
  gstin: string;
  reference: string;
  date: string;
  kind: "invoice" | "credit" | "debit";
  amounts: TaxAmounts;
  eligible: boolean | null;
  reverseCharge: boolean;
  amended?: boolean;
  bookId?: string;
  vendor?: string | null;
};
export type Statement = { gstin: string; period: string; documents: ReconDocument[]; excluded: string[] };

export class ReconciliationInputError extends Error {}

const fields = ["taxable", "cgst", "sgst", "igst", "cess"] as const;
const emptyAmounts = (): TaxAmounts => ({ taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 });

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ReconciliationInputError("Invalid GSTR-2B file structure");
  return value as Record<string, unknown>;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new ReconciliationInputError("Invalid GSTR-2B document group");
  return value;
}

export function normalizeGSTIN(value: unknown) {
  const gstin = typeof value === "string" ? value.trim().toUpperCase() : "";
  return gstin && validateGSTIN(gstin).valid ? gstin : null;
}

export function statementDate(value: unknown) {
  if (typeof value !== "string") return null;
  const source = value.trim();
  const gst = /^(\d{2})[-/](\d{2})[-/](20\d{2})$/.exec(source);
  const iso = gst ? `${gst[3]}-${gst[2]}-${gst[1]}` : source;
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(iso + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

export function financialYearKey(date: string) {
  const year = Number(date.slice(0, 4));
  return Number(date.slice(5, 7)) >= 4 ? year : year - 1;
}

export function normalizeReference(value: unknown) {
  const reference = typeof value === "string" ? value.trim().toUpperCase() : "";
  return reference.length > 0 && reference.length <= 64 ? reference : null;
}

export function amountInPaise(value: unknown) {
  if (value == null || value === "") return 0;
  const text = typeof value === "number" || typeof value === "string" ? String(value).trim() : "";
  const parts = /^(-?)(\d{1,11})(?:\.(\d{1,2}))?$/.exec(text);
  if (!parts) throw new ReconciliationInputError("GSTR-2B contains an invalid amount");
  return (parts[1] ? -1 : 1) * (Number(parts[2]) * 100 + Number((parts[3] ?? "").padEnd(2, "0")));
}

function readAmounts(row: Record<string, unknown>) {
  return {
    taxable: amountInPaise(row.txval),
    cgst: amountInPaise(row.cgst ?? row.camt),
    sgst: amountInPaise(row.sgst ?? row.samt),
    igst: amountInPaise(row.igst ?? row.iamt),
    cess: amountInPaise(row.cess ?? row.csamt),
  };
}

function documentAmounts(row: Record<string, unknown>, kind: ReconDocument["kind"], amended: boolean) {
  if (row.txval == null && (!Array.isArray(row.itms) || row.itms.length === 0)) {
    throw new ReconciliationInputError("GSTR-2B contains a document without a taxable value");
  }
  const amounts = row.itms == null ? readAmounts(row) : array(row.itms).reduce<TaxAmounts>((total, item) => {
    const line = object(item);
    const values = readAmounts(object(line.itm_det ?? line));
    for (const key of fields) {
      total[key] += values[key];
      if (!Number.isSafeInteger(total[key])) throw new ReconciliationInputError("GSTR-2B amount exceeds the supported range");
    }
    return total;
  }, emptyAmounts());
  if (amended) return amounts;
  if (kind !== "credit" && fields.some((key) => amounts[key] < 0)) {
    throw new ReconciliationInputError("A non-credit document contains a negative amount");
  }
  return signedAmounts(amounts, kind);
}

export function signedAmounts(amounts: TaxAmounts, kind: ReconDocument["kind"]) {
  const sign = kind === "credit" ? -1 : 1;
  const result = emptyAmounts();
  for (const key of fields) result[key] = Math.abs(amounts[key]) * sign || 0;
  return result;
}

export function parseGstr2b(input: unknown): Statement {
  const root = object(input);
  const payload = root.data == null ? root : object(root.data);
  const gstin = normalizeGSTIN(payload.gstin);
  const rawPeriod = typeof payload.fp === "string" ? payload.fp : typeof payload.rtnprd === "string" ? payload.rtnprd : "";
  const period = /^\d{6}$/.test(rawPeriod) ? `${rawPeriod.slice(2)}-${rawPeriod.slice(0, 2)}` : rawPeriod;
  if (!gstin || !statementPeriodPattern.test(period)) throw new ReconciliationInputError("The GSTR-2B GSTIN or filing period is missing or invalid");
  const sections = object(payload.docdata);
  const documents: ReconDocument[] = [];
  const supported = new Set(["b2b", "b2ba", "cdnr", "cdnra"]);
  const excluded: string[] = [];
  for (const [section, groups] of Object.entries(sections)) {
    if (!supported.has(section)) {
      if (groups && (!Array.isArray(groups) || groups.length)) {
        excluded.push(/^[a-z0-9_]{1,30}$/i.test(section) ? section : "unknown section");
      }
      continue;
    }
    if (groups == null) continue;
    const notes = section.startsWith("cdn");
    for (const item of array(groups)) {
      const supplier = object(item);
      const supplierGstin = normalizeGSTIN(supplier.ctin);
      if (!supplierGstin) throw new ReconciliationInputError("GSTR-2B contains an invalid supplier GSTIN");
      for (const document of array(notes ? supplier.nt : supplier.inv)) {
        const row = object(document);
        const reference = normalizeReference(notes ? row.ntnum ?? row.nt_num : row.inum);
        const date = statementDate(notes ? row.ntdt ?? row.nt_dt : row.dt ?? row.idt);
        const kind = notes ? row.nttyp ?? row.ntty : "invoice";
        if (!reference || !date || (kind !== "invoice" && kind !== "C" && kind !== "D")) {
          throw new ReconciliationInputError("GSTR-2B contains a missing or invalid document number, date, or type");
        }
        if (documents.length >= MAX_RECON_ROWS) throw new ReconciliationInputError("A statement can contain up to 10,000 supported documents");
        const type = kind === "C" ? "credit" : kind === "D" ? "debit" : "invoice";
        documents.push({
          gstin: supplierGstin, reference, date, kind: type, amounts: documentAmounts(row, type, section.endsWith("a")),
          eligible: row.itcavl === "Y" ? true : row.itcavl === "N" ? false : null,
          reverseCharge: row.rev === "Y" || row.rchrg === "Y",
          ...(section.endsWith("a") ? { amended: true } : {}),
        });
      }
    }
  }
  return { gstin, period, documents, excluded: [...new Set(excluded)].sort() };
}

export const reconStatuses = ["matched", "mismatch", "missing_in_books", "missing_in_2b", "review"] as const;
type ReconStatus = typeof reconStatuses[number];
type Row = {
  status: ReconStatus; books: ReconDocument[]; statement: ReconDocument[];
  reasons: string[]; estimatedExposure: number;
};

function groupKey(row: ReconDocument) {
  return JSON.stringify([row.gstin, row.reference, row.kind, financialYearKey(row.date)]);
}

export function reconcileStatement(statement: Statement, books: ReconDocument[], incompleteBooks = 0) {
  const groups = new Map<string, { books: ReconDocument[]; statement: ReconDocument[] }>();
  const add = (record: ReconDocument, side: "books" | "statement") => {
    const key = groupKey(record);
    let group = groups.get(key);
    if (!group) { group = { books: [], statement: [] }; groups.set(key, group); }
    group[side].push(record);
  };
  for (const row of statement.documents) add(row, "statement");
  for (const row of books) if (row.date.startsWith(statement.period) || groups.has(groupKey(row))) add(row, "books");
  const rows: Row[] = [];
  for (const pair of groups.values()) {
    const [book] = pair.books;
    const [portal] = pair.statement;
    const row: Row = { ...pair, status: "matched", reasons: [], estimatedExposure: 0 };
    if (pair.books.length > 1 || pair.statement.length > 1 || portal?.amended) {
      row.status = "review";
      row.reasons.push(portal?.amended ? "Amendment requires review" : "Duplicate document identity");
    } else if (!book) {
      row.status = "missing_in_books";
    } else if (!portal) {
      row.status = "missing_in_2b";
    } else {
      if (book.date !== portal.date) row.reasons.push("Document date differs");
      for (const field of fields) {
        if (book.amounts[field] !== portal.amounts[field]) row.reasons.push(`${field.toUpperCase()} differs`);
      }
      if (book.eligible === true && portal.eligible === false) row.reasons.push("2B marks ITC unavailable");
      if (book.reverseCharge !== portal.reverseCharge) row.reasons.push("Reverse charge flag differs");
      if (row.reasons.length) row.status = "mismatch";
    }
    if ((row.status === "missing_in_2b" || row.status === "mismatch") && book?.eligible === true &&
        book.date.startsWith(statement.period) && !book.reverseCharge && !portal?.reverseCharge &&
        book.kind !== "credit" && !statement.excluded.length) {
      for (const field of fields.slice(1)) {
        const confirmed = portal && portal.eligible !== false && portal.date === book.date ? portal.amounts[field] : 0;
        row.estimatedExposure += Math.max(0, book.amounts[field] - confirmed);
      }
    }
    rows.push(row);
  }
  const counts = Object.fromEntries(reconStatuses.map((status) => [status, 0])) as Record<ReconStatus, number>;
  const vendors = new Map<string, { gstin: string; vendor: string | null; estimatedExposure: number; documents: number }>();
  let estimatedExposure = 0;
  for (const row of rows) {
    counts[row.status]++;
    const book = row.books[0];
    if (!row.estimatedExposure || !book) continue;
    const item = vendors.get(book.gstin) ?? { gstin: book.gstin, vendor: book.vendor ?? null, documents: 0, estimatedExposure: 0 };
    item.estimatedExposure += row.estimatedExposure;
    item.documents++;
    estimatedExposure += row.estimatedExposure;
    if (!Number.isSafeInteger(estimatedExposure)) throw new ReconciliationInputError("Estimated exposure exceeds the supported range");
    vendors.set(book.gstin, item);
  }
  return {
    period: statement.period, gstin: statement.gstin, excluded: statement.excluded,
    incompleteBooks, counts, rows, estimatedExposure,
    vendors: [...vendors.values()].sort((a, b) => b.estimatedExposure - a.estimatedExposure),
  };
}
