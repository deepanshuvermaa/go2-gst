import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { exportAccountData } from "@/lib/account-data";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  return NextResponse.json(await exportAccountData(auth.user.id), { headers: {
    "Content-Disposition": 'attachment; filename="go2gst-account.json"',
    "Cache-Control": "private, no-store",
  } });
}
