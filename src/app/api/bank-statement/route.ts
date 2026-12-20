import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { extractStatement } from "@/lib/bank-extract";
import { classifySpend } from "@/lib/tax-rules";
import { reportOperationalError } from "@/lib/operational-errors";
import { isPdf, readDocumentForm, UploadError, uploadErrorResponse } from "@/lib/uploads";

export const runtime = "nodejs"; // unpdf/PDF.js needs the Node runtime, not edge

/**
 * POST /api/bank-statement  (multipart/form-data)
 *   file      — the statement (.pdf digital e-statement, or .csv export)
 *   password  — (optional) PDF open password
 *   save      — "true" to persist to BankStatement/BankTransaction (feeds ITR)
 *
 * Returns the parsed transactions PLUS a reconciliation verdict:
 *   statementBalanced (opening + credits − debits ≈ closing) and per-row
 *   balance-delta verification. If the PDF is password-protected or scanned,
 *   the response says exactly what the user must do.
 */
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  let upload: Awaited<ReturnType<typeof readDocumentForm>>;
  try {
    upload = await readDocumentForm(req);
    if (!isPdf(upload.bytes) && (!upload.file.name.toLowerCase().endsWith(".csv") || upload.bytes.includes(0))) {
      throw new UploadError("Use a PDF or CSV statement", 415);
    }
  } catch (error) {
    return uploadErrorResponse(error);
  }
  const { bytes, file, form } = upload;
  const passwordField = form.get("password");
  const password = typeof passwordField === "string" ? passwordField.slice(0, 256) : undefined;
  const save = form.get("save") === "true";
  const result = await extractStatement(bytes, isPdf(bytes) ? "statement.pdf" : file.name, password);

  // Guided error states — the frontend renders these as clear instructions.
  if (result.needsPassword) return NextResponse.json({ needsPassword: true }, { status: 200 });
  if (result.wrongPassword) return NextResponse.json({ wrongPassword: true }, { status: 200 });
  if (result.isScanned) return NextResponse.json({ isScanned: true, error: result.error }, { status: 200 });
  if (!result.ok) return NextResponse.json({ error: result.error || "Could not parse statement" }, { status: 200 });

  let statementId: string | null = null;
  let saveWarning: string | null = null;
  if (save) {
    try {
      const statement = await db.bankStatement.create({
        data: {
          userId: user.id,
          bankName: result.bankName,
          accountNumber: result.accountNumber,
          periodFrom: result.period.from ? new Date(result.period.from) : null,
          periodTo: result.period.to ? new Date(result.period.to) : null,
          openingBalance: result.reconciliation.openingBalance,
          closingBalance: result.reconciliation.closingBalance,
          bankTransactions: {
            create: result.transactions.map((t) => ({
              date: t.date ? new Date(t.date) : null,
              description: t.description,
              reference: t.reference,
              debit: t.debit,
              credit: t.credit,
              balance: t.balance,
              category: t.category,
              categoryConfidence: t.categoryConfidence,
            })),
          },
        },
      });
      statementId = statement.id;
    } catch {
      saveWarning = "The statement was parsed. Saving failed.";
      await reportOperationalError("bank_statement_save_failed", { route: "/api/bank-statement", method: "POST" });
    }
  }

  return NextResponse.json({
    ...result,
    transactions: result.transactions.map((txn) => ({ ...txn, spend: classifySpend(txn.description, txn.category) })),
    saved: !!statementId, statementId, saveWarning,
  });
}
