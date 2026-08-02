import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  buildITRInput,
  computeITR,
  computeAdvanceTax,
  computePresumptive,
  selectITRForm,
  buildITRJson,
  buildWorksheetHtml,
  LATEST_AY,
  type PresumptiveScheme,
} from "@/lib/itr";

/**
 * POST /api/itr — compute a full ITR (both regimes), select the form, build the
 * advance-tax schedule + portal JSON + worksheet, and (optionally) persist.
 *
 * Body: {
 *   assessmentYear?, residentialStatus?, ageBracket?,
 *   income?, deductions?, prepaid?, lockedToNewRegime?, computeInterest?,
 *   presumptive?: { scheme, grossReceipts, cashReceipts?, actualNetProfit? },
 *   profile?: { housePropertyCount?, hasForeignAssetsOrIncome?, isDirectorOrUnlistedShares?, hasBroughtForwardLosses? },
 *   persist?: boolean
 * }
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const assessmentYear = body.assessmentYear || LATEST_AY;

  // 1. Presumptive (Stage B) — if provided, it sets business income.
  let presumptiveResult = null;
  let presumptiveScheme: PresumptiveScheme | null = null;
  const income = { ...(body.income || {}) };
  if (body.presumptive?.scheme && body.presumptive?.grossReceipts != null) {
    presumptiveResult = computePresumptive({
      assessmentYear,
      scheme: body.presumptive.scheme as PresumptiveScheme,
      grossReceipts: Number(body.presumptive.grossReceipts) || 0,
      cashReceipts: Number(body.presumptive.cashReceipts) || 0,
      actualNetProfit: body.presumptive.actualNetProfit != null ? Number(body.presumptive.actualNetProfit) : undefined,
    });
    presumptiveScheme = body.presumptive.scheme;
    income.businessIncome = presumptiveResult.recommendedBusinessIncome;
  }

  // 2. Engine (Stage C).
  let input;
  let result;
  try {
    input = buildITRInput({ ...body, assessmentYear, income });
    result = computeITR(input);
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  // 3. Form selection (Stage D).
  const profile = body.profile || {};
  const inc = input.income;
  const hasCapitalGains = inc.stcg111A > 0 || inc.stcgNormal > 0 || inc.ltcg112A > 0 || inc.ltcg112Other > 0;
  const form = selectITRForm({
    totalIncome: Math.max(result.oldRegime.grossTotalIncome, result.newRegime.grossTotalIncome),
    isResident: input.residentialStatus === "RESIDENT",
    hasSalary: inc.salary > 0,
    housePropertyCount: Number(profile.housePropertyCount ?? (inc.housePropertyIncome !== 0 ? 1 : 0)),
    hasCapitalGains,
    hasVDA: inc.vda > 0,
    hasBusinessIncome: inc.businessIncome > 0,
    usesPresumptive: presumptiveScheme != null,
    hasForeignAssetsOrIncome: !!profile.hasForeignAssetsOrIncome,
    isDirectorOrUnlistedShares: !!profile.isDirectorOrUnlistedShares,
    hasBroughtForwardLosses: !!profile.hasBroughtForwardLosses,
  });

  // 4. Advance tax (Stage F input) — on the recommended regime's net liability.
  const rec = result.recommended === "old" ? result.oldRegime : result.newRegime;
  const advanceTax = computeAdvanceTax(rec.totalTaxLiability, assessmentYear, {
    alreadyPaid: input.prepaid.tds + input.prepaid.tcs + input.prepaid.advanceTaxPaid,
    presumptive: presumptiveScheme != null,
  });

  // 5. Export (Stage E) — portal JSON w/ rupee cross-check + worksheet.
  const itrJson = buildITRJson(input, result, form.form);
  const worksheetHtml = buildWorksheetHtml(input, result);

  const payload = {
    ...result,
    presumptive: presumptiveResult,
    form,
    advanceTax,
    itrJson,
    reconciled: itrJson.crossCheck.reconciled,
  };

  // 6. Persist (upsert by user + AY).
  if (body.persist) {
    const saved = await db.iTRComputation.upsert({
      where: { userId_assessmentYear: { userId: user.id, assessmentYear } },
      create: {
        userId: user.id,
        assessmentYear,
        financialYear: result.financialYear,
        residentialStatus: input.residentialStatus,
        ageBracket: input.ageBracket,
        reconciledInput: input as object,
        recommendedRegime: result.recommended,
        oldRegimeResult: result.oldRegime as object,
        newRegimeResult: result.newRegime as object,
        selectedForm: form.form,
        presumptiveScheme,
        itrJson: itrJson as object,
        worksheetHtml,
        advanceTaxSchedule: advanceTax as object,
      },
      update: {
        financialYear: result.financialYear,
        residentialStatus: input.residentialStatus,
        ageBracket: input.ageBracket,
        reconciledInput: input as object,
        recommendedRegime: result.recommended,
        oldRegimeResult: result.oldRegime as object,
        newRegimeResult: result.newRegime as object,
        selectedForm: form.form,
        presumptiveScheme,
        itrJson: itrJson as object,
        worksheetHtml,
        advanceTaxSchedule: advanceTax as object,
      },
    });
    return NextResponse.json({ ...payload, id: saved.id, saved: true });
  }

  return NextResponse.json(payload);
}

/** GET /api/itr — list saved computations for the user. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const computations = await db.iTRComputation.findMany({
    where: { userId: user.id },
    orderBy: { assessmentYear: "desc" },
    select: {
      id: true,
      assessmentYear: true,
      financialYear: true,
      recommendedRegime: true,
      selectedForm: true,
      presumptiveScheme: true,
      status: true,
      remindersEnabled: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({ computations });
}
