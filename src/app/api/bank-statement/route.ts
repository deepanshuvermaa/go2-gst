import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { extractStatement } from "@/lib/bank-extract";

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
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await req.formData();
  const file = form.get("file") as File | null;
  const password = (form.get("password") as string) || undefined;
  const save = form.get("save") === "true";
  if (!file) return NextResponse.json({ error: "No file uploaded" }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await extractStatement(bytes, file.name, password);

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
    } catch (e) {
      // DB unavailable — still return the parsed result so parsing is testable.
      saveWarning = "Parsed successfully, but could not save (database unavailable). Check DATABASE_URL.";
      console.error("[bank-statement] save failed:", (e as Error).message);
    }
  }

  return NextResponse.json({ ...result, saved: !!statementId, statementId, saveWarning });
}
