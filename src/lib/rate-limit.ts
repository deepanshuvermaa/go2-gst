import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "./db";

export async function enforceLimit(scope: string, actor: string, limit: number) {
  const key = scope + ":" + createHash("sha256").update(actor).digest("hex");
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, CURRENT_TIMESTAMP + INTERVAL '1 minute')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN EXCLUDED."expiresAt" ELSE "RateLimit"."expiresAt" END
    WHERE "RateLimit"."expiresAt" <= CURRENT_TIMESTAMP OR "RateLimit"."count" < ${limit}
    RETURNING "count"
  `;
  if (rows.length) return null;
  return NextResponse.json({ error: "Rate limit exceeded" }, {
    status: 429,
    headers: { "Retry-After": "60", "Cache-Control": "no-store" },
  });
}
