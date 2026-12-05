import { NextRequest, NextResponse } from "next/server";
import { hasRecentSession, requireUser } from "@/lib/auth";
import { AccountDeletionBlocked, requestAccountDeletion } from "@/lib/account-data";
import { readLimitedBody, UploadError, uploadErrorResponse } from "@/lib/uploads";

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  try {
    const raw = await readLimitedBody(request, 1024);
    const body = JSON.parse(raw.toString("utf8"));
    if (body?.confirmation !== "DELETE") {
      return NextResponse.json({ error: "Type DELETE to confirm account deletion" }, { status: 400 });
    }
    if (!await hasRecentSession(auth.user.id)) {
      return NextResponse.json({ error: "Sign in again before requesting account deletion" }, { status: 403 });
    }
    const deletionAfter = await requestAccountDeletion(auth.user.id);
    const response = NextResponse.json({ deletionAfter }, { status: 202 });
    response.cookies.set("session", "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax" });
    return response;
  } catch (error) {
    if (error instanceof UploadError) return uploadErrorResponse(error);
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid deletion request" }, { status: 400 });
    if (error instanceof AccountDeletionBlocked) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
