import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebase-admin";
import { db } from "@/lib/db";
import { enforceLimit } from "@/lib/rate-limit";
import { hashToken } from "@/lib/service-auth";
import { readLimitedBody, UploadError, uploadErrorResponse } from "@/lib/uploads";
import { reportOperationalError } from "@/lib/operational-errors";
import { LEGAL_VERSION } from "@/lib/legal";
import { isSuperAdminPhone } from "@/lib/features";
import { EXPERIMENTS, isVariantOf } from "@/lib/experiments";

export const dynamic = "force-dynamic";

class PasswordWithoutPhone extends Error {}

export async function POST(req: NextRequest) {
  if (req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return NextResponse.json({ error: "Expected JSON" }, { status: 415 });
  }
  try {
    const limited = await enforceLimit("session-request", "global", 120);
    if (limited) return limited;
    const raw = await readLimitedBody(req, 16_384);
    const body = await new Response(new Uint8Array(raw)).json().catch(() => null);
    const idToken = body?.idToken;
    if (typeof idToken !== "string" || !idToken || idToken.length > 8192) {
      return NextResponse.json({ error: "No token" }, { status: 400 });
    }
    if (body?.acceptedTerms !== LEGAL_VERSION) {
      return NextResponse.json({ error: "Accept the current terms and privacy notice to continue" }, { status: 400 });
    }

    const decoded = await getAdminAuth().verifyIdToken(idToken, true).catch(() => null);
    // Email and password only work after the person has verified their phone once
    // and linked the password to that same Firebase identity.
    const provider = decoded?.firebase.sign_in_provider;
    if (!decoded || (provider !== "phone" && provider !== "password") || Date.now() / 1000 - decoded.auth_time > 300) {
      return NextResponse.json({ error: "Sign in again with your phone" }, { status: 401 });
    }
    const phone = decoded.phone_number;
    if (!phone) {
      if (provider === "password") return NextResponse.json({ error: "Sign in with your phone OTP first, then add a password" }, { status: 401 });
      return NextResponse.json({ error: "No phone in token" }, { status: 400 });
    }

    const accountLimit = await enforceLimit("session-account", phone, 5);
    if (accountLimit) return accountLimit;

    const token = crypto.randomUUID();
    const user = await db.$transaction(async (transaction) => {
      // Claim a legacy phone-only account once. A Firebase identity cannot be
      // replaced through the session endpoint, even when the phone was recycled.
      const [account] = await transaction.$queryRaw<{ id: string; phone: string; name: string | null; suspendedAt: Date | null; inserted: boolean }[]>`
        INSERT INTO "User" ("id", "phone", "firebaseUid", "termsVersion", "termsAcceptedAt", "updatedAt")
        VALUES (${crypto.randomUUID()}, ${phone}, ${decoded.uid}, ${LEGAL_VERSION}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT ("phone") DO UPDATE
          SET "firebaseUid" = EXCLUDED."firebaseUid", "updatedAt" = EXCLUDED."updatedAt",
              "termsVersion" = EXCLUDED."termsVersion",
              "termsAcceptedAt" = CASE WHEN "User"."termsVersion" IS DISTINCT FROM EXCLUDED."termsVersion"
                THEN EXCLUDED."termsAcceptedAt" ELSE "User"."termsAcceptedAt" END
          WHERE "User"."deletionRequestedAt" IS NULL
            AND ("User"."firebaseUid" IS NULL OR "User"."firebaseUid" = EXCLUDED."firebaseUid")
        RETURNING "id", "phone", "name", "suspendedAt", (xmax = 0) AS "inserted"
      `;
      if (!account) return null;
      if (account.inserted && provider !== "phone") throw new PasswordWithoutPhone();
      // Credit a new sign-up to the headlines this visitor was shown.
      if (account.inserted) {
        for (const experiment of Object.values(EXPERIMENTS)) {
          const variant = req.cookies.get(experiment.cookie)?.value;
          if (isVariantOf(experiment, variant)) {
            await transaction.experimentEvent.create({ data: { experiment: experiment.id, variant: variant!, event: "signup" } });
          }
        }
      }
      if (isSuperAdminPhone(phone)) {
        await transaction.user.update({ where: { id: account.id }, data: { role: "ADMIN", suspendedAt: null, suspendReason: null } });
      } else if (process.env.SIGNUP_REQUIRES_APPROVAL === "true" && account.inserted) {
        // New accounts wait for an admin when approval mode is on.
        await transaction.user.update({ where: { id: account.id }, data: { suspendedAt: new Date(), suspendReason: "PENDING_APPROVAL" } });
        return { ...account, suspendedAt: new Date(), suspendReason: "PENDING_APPROVAL" };
      } else if (account.suspendedAt) {
        const { suspendReason } = await transaction.user.findUniqueOrThrow({ where: { id: account.id }, select: { suspendReason: true } });
        return { ...account, suspendReason };
      }

      await transaction.session.create({
        data: {
          userId: account.id,
          token: hashToken(token),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      return { ...account, suspendReason: null as string | null };
    });
    if (!user) return NextResponse.json({ error: "This sign-in needs account recovery" }, { status: 409 });
    if (user.suspendedAt) {
      return NextResponse.json({
        error: user.suspendReason === "PENDING_APPROVAL"
          ? "Your account is waiting for an admin to approve it. Try signing in again later."
          : "Your access has been revoked. Contact support if you think this is a mistake.",
      }, { status: 403 });
    }

    const res = NextResponse.json({ success: true, user: { id: user.id, phone: user.phone, name: user.name } });
    res.cookies.set("session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60,
      path: "/",
    });

    return res;
  } catch (error) {
    if (error instanceof UploadError) return uploadErrorResponse(error);
    if (error instanceof PasswordWithoutPhone) {
      return NextResponse.json({ error: "Sign in with your phone OTP first, then add a password" }, { status: 401 });
    }
    await reportOperationalError("session_creation_failed", { route: "/api/auth/session", method: "POST" });
    return NextResponse.json({ error: "Sign-in temporarily unavailable" }, { status: 503 });
  }
}
