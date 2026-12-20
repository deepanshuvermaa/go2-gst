import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { gstRateWarning, parseGstRate } from "@/lib/gst-rates";
import { cleanOCRText, extractText } from "@/lib/doc-ocr";
import { readBuyScan } from "@/lib/invoice-text";
import { looksLikeCapital, purchaseImpact, type PayMode } from "@/lib/tax-rules";
import { enforceLimit } from "@/lib/rate-limit";
import { imageMimeType, isPdf, readDocumentForm, UploadError, uploadErrorResponse } from "@/lib/uploads";

function payMode(value: unknown): PayMode {
  return value === "personal" || value === "cash" ? value : "business";
}

function advice(body: Record<string, unknown>) {
  const itemCategory = typeof body.itemCategory === "string" ? body.itemCategory.trim().slice(0, 80) : "";
  const basePrice = Number(body.basePrice);
  const gstRate = parseGstRate(body.gstRate);
  const businessIncome = Number(body.businessIncome);
  const taxRegime = body.taxRegime === "old" ? "old" : "new";
  const rateError = gstRateWarning(gstRate);
  if (!itemCategory || !Number.isFinite(basePrice) || basePrice <= 0 || !Number.isFinite(businessIncome) || businessIncome < 0 || rateError) {
    return { error: rateError || "Enter the item, price, GST rate and your yearly business income." };
  }
  return purchaseImpact({
    itemCategory, basePrice, gstRate, businessIncome, taxRegime,
    capital: body.capital === true,
    includesGst: body.includesGst === true,
    documentType: typeof body.documentType === "string" ? body.documentType : null,
    sellerGstinValid: typeof body.sellerGstinValid === "boolean" ? body.sellerGstinValid : null,
    paymentMode: payMode(body.paymentMode),
    paidAmount: Number.isFinite(Number(body.paidAmount)) ? Number(body.paidAmount) : null,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const limited = await enforceLimit("before-you-buy", auth.user.id, 20);
  if (limited) return limited;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.startsWith("multipart/form-data;")) {
    try {
      const { form, bytes } = await readDocumentForm(request);
      const text = isPdf(bytes)
        ? (await extractText(bytes, "pdf")).text
        : (await imageMimeType(bytes), cleanOCRText((await extractText(bytes, "image")).text));
      const scan = { ...readBuyScan(text), capital: looksLikeCapital(text) };
      const paymentMode = payMode(form.get("paymentMode"));
      const businessIncome = Number(form.get("businessIncome"));
      const taxRegime = form.get("taxRegime") === "old" ? "old" : "new";
      if (scan.basePrice == null) {
        return NextResponse.json({ scan, error: "I could read the label, but not the price. Type the price and check again." }, { status: 422 });
      }
      const result = advice({
        itemCategory: scan.itemCategory, basePrice: scan.basePrice, gstRate: scan.gstRate, businessIncome, taxRegime, capital: scan.capital,
        includesGst: scan.includesGst, documentType: scan.documentType, sellerGstinValid: scan.sellerGstinValid,
        paymentMode, paidAmount: scan.paidAmount,
      });
      if ("error" in result) return NextResponse.json({ scan, error: result.error }, { status: 400 });
      return NextResponse.json({ scan, ...result });
    } catch (error) {
      if (error instanceof UploadError) return uploadErrorResponse(error);
      throw error;
    }
  }

  const body = await request.json().catch(() => null);
  const result = advice(body ?? {});
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
