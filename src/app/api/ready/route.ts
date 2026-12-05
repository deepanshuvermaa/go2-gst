import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await db.$queryRawUnsafe("SELECT 1");
    return NextResponse.json({ status: "ready", service: "go2-gst" });
  } catch {
    return NextResponse.json({ status: "not_ready", reason: "database_unavailable" }, { status: 503 });
  }
}