import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enforceLimit } from "@/lib/rate-limit";
import { HERO_EVENTS, HERO_EXPERIMENT, isHeroVariant } from "@/lib/hero-variants";

// Public: the landing page reports which headline a visitor saw and what they did.
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limited = await enforceLimit("experiment", ip, 30);
  if (limited) return limited;
  const body = await req.json().catch(() => null);
  if (body?.experiment !== HERO_EXPERIMENT || !isHeroVariant(body?.variant) || !HERO_EVENTS.includes(body?.event)) {
    return NextResponse.json({ error: "Unknown experiment event" }, { status: 400 });
  }
  await db.experimentEvent.create({ data: { experiment: HERO_EXPERIMENT, variant: body.variant, event: body.event } });
  return new NextResponse(null, { status: 204 });
}
