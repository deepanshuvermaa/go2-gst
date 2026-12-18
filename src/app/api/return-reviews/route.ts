import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforceLimit } from "@/lib/rate-limit";
import { parseReportingMonth } from "@/lib/reporting-period";
import { decideReturnReview, listReturnReviews, readReturnReview, ReturnReviewError, submitReturnReview } from "@/lib/return-reviews";
import { readLimitedBody, UploadError, uploadErrorResponse } from "@/lib/uploads";

// Admins run their own business on Go2GST too, so they work with accountants as owners.
const isOwner = (role: string) => role === "CLIENT" || role === "ADMIN";

const privateHeaders = { "Cache-Control": "private, no-store" };
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9_-]{1,80}$/i.test(value);

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: privateHeaders });
}

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  const scope = isOwner(user.role) ? { userId: user.id }
    : user.role === "CA" && user.organizationId ? { accountantOrganizationId: user.organizationId } : null;
  if (!scope) return fail("Review access is unavailable", 403);

  const id = req.nextUrl.searchParams.get("id");
  if (id !== null) {
    if (!validId(id)) return fail("Invalid review identifier", 400);
    const review = await readReturnReview(scope, id);
    if (!review) return fail("Review unavailable", 404);
    const form = req.nextUrl.searchParams.get("form");
    if (form !== null) {
      if (form !== "gstr1" && form !== "gstr3b") return fail("Choose a GST return form", 400);
      if (review.decision !== "APPROVED") return fail("This GST draft is awaiting approval", 409);
      const snapshot = review.snapshot;
      if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || !snapshot[form]) {
        return fail("This approved GST form is unavailable", 404);
      }
      return NextResponse.json(snapshot[form], {
        headers: { ...privateHeaders, "Content-Disposition": `attachment; filename="${form === "gstr3b" ? "gstr3b-worksheet" : "gstr1"}-${review.period}-${review.id}.json"` },
      });
    }
    return NextResponse.json(review, {
      headers: { ...privateHeaders, "Content-Disposition": `attachment; filename="gst-review-${review.period}-${review.id}.json"` },
    });
  }
  const month = parseReportingMonth(req.nextUrl.searchParams.get("period"));
  if (!month) return fail("Select a reporting month", 400);
  return NextResponse.json({ reviews: await listReturnReviews(scope, month.period) }, { headers: privateHeaders });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;
  try {
    const data = JSON.parse((await readLimitedBody(req, 4096)).toString("utf8"));
    const limited = await enforceLimit("return-review-write", user.id, 30);
    if (limited) return limited;
    if (isOwner(user.role) && data?.action === "submit") {
      const month = parseReportingMonth(data.period);
      if (!month || !validId(data.organizationId)) return fail("Select a month and an accountant", 400);
      const review = await submitReturnReview(user.id, data.organizationId, month);
      return NextResponse.json({ review }, { status: 201, headers: privateHeaders });
    }
    if (user.role === "CA" && user.organizationId && data?.action === "decide") {
      if (!validId(data.id) || !["APPROVED", "CHANGES_REQUESTED"].includes(data.decision)) {
        return fail("Choose a review decision", 400);
      }
      const reason = typeof data.reason === "string" ? data.reason.trim() : "";
      if (data.decision === "CHANGES_REQUESTED" && (!reason || reason.length > 500)) {
        return fail("Enter a reason of up to 500 characters", 400);
      }
      await decideReturnReview(user.organizationId, data.id, data.decision, data.decision === "CHANGES_REQUESTED" ? reason : null);
      return NextResponse.json({ success: true }, { headers: privateHeaders });
    }
    return fail("This account cannot perform that review action", 403);
  } catch (error) {
    if (error instanceof ReturnReviewError) return fail(error.message, error.status);
    if (error instanceof UploadError) return uploadErrorResponse(error);
    if (error instanceof SyntaxError) return fail("Invalid request", 400);
    throw error;
  }
}
