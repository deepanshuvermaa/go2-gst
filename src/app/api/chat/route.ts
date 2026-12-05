import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { completeForAccount, TEXT_MODEL } from "@/lib/ai-provider";
import { QuotaExceededError } from "@/lib/entitlements";
import { reportOperationalError } from "@/lib/operational-errors";
import { enforceLimit } from "@/lib/rate-limit";
import { readLimitedBody, uploadErrorResponse } from "@/lib/uploads";

function isChatMessage(value: unknown): value is { role: "user" | "assistant"; content: string } {
  if (!value || typeof value !== "object" || !("role" in value) || !("content" in value)) return false;
  return (value.role === "user" || value.role === "assistant") && typeof value.content === "string" && value.content.length <= 4000;
}

const TAX_KNOWLEDGE = `You are an expert Indian Chartered Accountant AI assistant. You help small businesses save money on taxes.

KEY RULES YOU KNOW:
- GST ITC can only be claimed with valid tax invoice from registered dealer (GSTIN on bill)
- Section 17(5) blocks ITC on: food/beverages, motor vehicles, health/fitness, club membership, construction (with exceptions)
- ITC exceptions: vehicles for goods transport/passenger service, food as outdoor catering for clients, health insurance if mandatory for all employees
- Composition scheme: 1% tax for goods (turnover <1.5Cr), 6% for services (<50L). No ITC, no interstate sales, quarterly filing
- QRMP: quarterly filing for turnover <5Cr. Use IFF for B2B invoices monthly
- ITC must be claimed by 30 Nov of next FY or in annual return, whichever is earlier
- Reverse Charge (RCM): buyer pays GST when buying from unregistered dealer. Can claim as ITC immediately
- HSN 4-digit mandatory for turnover >5Cr, 6-digit for >5Cr on B2B
- Late filing penalty: ₹50/day CGST + ₹50/day SGST (max ₹5000 per return)
- Interest on late payment: 18% p.a. on net tax liability
- E-invoice mandatory for turnover >5Cr
- TDS under GST: 2% (1% CGST + 1% SGST) for government contracts >2.5L
- Income tax: Old regime slabs vs New regime (no deductions but lower rates)
- 80C: up to 1.5L deduction (PPF, ELSS, LIC, tuition fees)
- 80D: health insurance premium (25K self, 50K parents senior citizen)
- HRA exemption: min of (actual HRA, 50%/40% of salary, rent paid - 10% salary)
- Section 44AD: presumptive taxation for business <2Cr (8% of turnover deemed profit, 6% for digital)
- Section 44ADA: presumptive for professionals <50L (50% deemed profit)

RESPONSE STYLE:
- Always give specific ₹ amounts when possible
- Reference exact sections/rules
- Give actionable steps, not just theory
- If user's data is available, personalize the answer
- Keep answers concise but complete
- Use simple Hindi-English mix if user writes in Hindi`;

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const limited = await enforceLimit("chat", user.id, 10);
  if (limited) return limited;
  let body;
  try {
    const raw = await readLimitedBody(req, 48 * 1024);
    body = JSON.parse(raw.toString("utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    return uploadErrorResponse(error);
  }
  const { message, history } = body ?? {};
  if (typeof message !== "string" || !message.trim() || message.length > 4000) {
    return NextResponse.json({ error: "Enter a message of at most 4,000 characters" }, { status: 400 });
  }
  const context = Array.isArray(history) ? history.slice(-6).filter(isChatMessage) : [];

  // Fetch user's financial context
  const txSummary = await db.transaction.aggregate({
      where: { userId: user.id },
      _sum: { grandTotal: true, totalCgst: true, totalSgst: true, totalIgst: true, totalTax: true },
      _count: true,
  });

  const itcData = await db.transaction.aggregate({
    where: { userId: user.id, itcEligible: true },
    _sum: { totalTax: true },
  });

  // Latest saved ITR computation — lets the assistant answer regime / what-do-I-owe
  // / which-form questions from the user's own figures instead of generic theory.
  const itr = await db.iTRComputation.findFirst({
    where: { userId: user.id },
    orderBy: { assessmentYear: "desc" },
  });

  let itrContext = "";
  if (itr) {
    const rec = (itr.recommendedRegime === "old" ? itr.oldRegimeResult : itr.newRegimeResult) as {
      taxableSlabIncome?: number;
      totalWithInterest?: number;
      balanceDue?: number;
      refund?: number;
    } | null;
    itrContext = `
USER'S ITR (AY ${itr.assessmentYear}):
- Recommended regime: ${itr.recommendedRegime}
- Recommended form: ${itr.selectedForm || "TBD"}${itr.presumptiveScheme ? ` (presumptive ${itr.presumptiveScheme})` : ""}
- Taxable income: ₹${Number(rec?.taxableSlabIncome || 0).toLocaleString("en-IN")}
- Total tax: ₹${Number(rec?.totalWithInterest || 0).toLocaleString("en-IN")}
- ${Number(rec?.balanceDue || 0) > 0 ? `Balance payable: ₹${Number(rec?.balanceDue).toLocaleString("en-IN")}` : `Refund: ₹${Number(rec?.refund || 0).toLocaleString("en-IN")}`}
When answering ITR questions, use these figures. Explain factual options and trade-offs — never recommend buying a specific policy/product. Remind the user this is not professional advice and they must reconcile with Form 26AS/AIS.`;
  }

  const userContext = `
USER'S FINANCIAL DATA:
- Total bills: ${txSummary._count}
- Total expenses: ₹${Number(txSummary._sum.grandTotal || 0).toLocaleString("en-IN")}
- Total GST paid: ₹${Number(txSummary._sum.totalTax || 0).toLocaleString("en-IN")}
- ITC claimable: ₹${Number(itcData._sum.totalTax || 0).toLocaleString("en-IN")}
${itrContext}`;

  try {
    const reply = await completeForAccount(user.id, {
      model: TEXT_MODEL,
      messages: [
        { role: "system", content: TAX_KNOWLEDGE + "\n\n" + userContext },
        ...context,
        { role: "user", content: message },
      ],
      temperature: 0.3,
      maxTokens: 1024,
    });
    return NextResponse.json({ reply });
  } catch (error) {
    if (error instanceof QuotaExceededError) return NextResponse.json({ error: error.message }, { status: 429 });
    await reportOperationalError("ai_chat_failed", { route: "/api/chat", method: "POST" });
    return NextResponse.json({ error: "AI service unavailable" }, { status: 503 });
  }
}
