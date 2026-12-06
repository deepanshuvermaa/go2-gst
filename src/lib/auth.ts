import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import type { User, Organization } from "@prisma/client";
import { db } from "./db";
import { hashToken } from "./service-auth";
import { featureForPath, isSuperAdminPhone } from "./features";

type UserWithOrg = User & { organization: Organization | null };

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;

  if (token && token.length <= 128) {
    const session = await db.session.findUnique({
      where: { token: hashToken(token) },
      include: { user: { include: { ownedOrganization: true } } },
    });
    if (session?.user.deletionRequestedAt || session?.user.suspendedAt) return null;
    if (session && session.expiresAt > new Date()) return withOwnedOrganization(session.user);
  }

  // Local testing only: DISABLE_AUTH → act as a dev user. Hard-gated to
  // non-production so production auth can never be bypassed via this flag.
  if (process.env.DISABLE_AUTH === "true" && process.env.NODE_ENV === "development") {
    return getDevUser();
  }

  return null;
}

function withOwnedOrganization({ ownedOrganization, ...user }: User & { ownedOrganization: Organization | null }): UserWithOrg {
  return { ...user, organizationId: ownedOrganization?.id ?? null, organization: ownedOrganization };
}

/**
 * Returns a stable local dev user so API routes work without login. Uses a real
 * DB user when the database is reachable; if the DB is DOWN, falls back to a
 * synthetic in-memory user so DB-free features (e.g. PDF parsing) still work.
 */
async function getDevUser(): Promise<UserWithOrg> {
  try {
    const existing = await db.user.findUnique({
      where: { phone: "+910000000000" },
      include: { ownedOrganization: true },
    });
    if (existing) return withOwnedOrganization(existing);
    return withOwnedOrganization(await db.user.create({
      data: { phone: "+910000000000", name: "Local Dev" },
      include: { ownedOrganization: true },
    }));
  } catch {
    return {
      id: "local-dev-user",
      phone: "+910000000000",
      firebaseUid: null,
      trialStartedAt: null,
      deletionRequestedAt: null,
      deletionLeaseUntil: null, termsVersion: null, termsAcceptedAt: null,
      suspendedAt: null, suspendReason: null, disabledFeatures: [], captureLimitOverride: null, aiRequestLimitOverride: null,
      name: "Local Dev",
      email: null,
      role: "CLIENT",
      organizationId: null,
      organization: null,
      telegramChatId: null,
      telegramLinkToken: null,
      telegramLinkExpiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }
}

export type AuthUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function hasRecentSession(userId: string) {
  const token = (await cookies()).get("session")?.value;
  if (!token || token.length > 128) return false;
  const now = new Date();
  return !!await db.session.findFirst({
    where: { token: hashToken(token), userId, expiresAt: { gt: now }, createdAt: { gte: new Date(now.getTime() - 15 * 60_000) } },
    select: { id: true },
  });
}

export async function requireUser(role?: AuthUser["role"]) {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  if (role && user.role !== role) {
    return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as const;
  }
  // Middleware passes the request path so a feature an admin switched off is
  // refused here, not just hidden from the menu.
  const feature = featureForPath((await headers()).get("x-go2gst-path") ?? "");
  if (feature && user.disabledFeatures.includes(feature)) {
    return { response: NextResponse.json({ error: "This feature is turned off for your account" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export function isSuperAdmin(user: { role: string; phone: string }) {
  return user.role === "ADMIN" && isSuperAdminPhone(user.phone);
}
