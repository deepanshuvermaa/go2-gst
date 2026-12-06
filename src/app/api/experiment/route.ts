import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enforceLimit } from "@/lib/rate-limit";
import { EXPERIMENT_EVENTS, findExperiment, isVariantOf } from "@/lib/experiments";

// Public: landing and sign-in pages report which headline a visitor saw and what
// they did. Sign-ups are recorded by the session route, never from here.
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limited = await enforceLimit("experiment", ip, 30);
  if (limited) return limited;
  const body = await req.json().catch(() => null);
  const experiment = findExperiment(body?.experiment);
  if (!experiment || !isVariantOf(experiment, body?.variant) || !EXPERIMENT_EVENTS.includes(body?.event)) {
    return NextResponse.json({ error: "Unknown experiment event" }, { status: 400 });
  }
  await db.experimentEvent.create({ data: { experiment: experiment.id, variant: body.variant, event: body.event } });
  return new NextResponse(null, { status: 204 });
}
