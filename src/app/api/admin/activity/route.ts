import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { AdminActionError, getActivity, resolveFeedback } from "@/lib/admin";

export async function GET() {
  const auth = await requireUser("ADMIN");
  if (auth.response) return auth.response;
  return NextResponse.json(await getActivity());
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser("ADMIN");
  if (auth.response) return auth.response;
  try {
    await resolveFeedback(auth.user, (await req.json().catch(() => null))?.feedbackId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AdminActionError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
