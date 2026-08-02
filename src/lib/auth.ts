import { cookies } from "next/headers";
import type { User, Organization } from "@prisma/client";
import { db } from "./db";

type UserWithOrg = User & { organization: Organization | null };

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;

  if (token) {
    const session = await db.session.findUnique({
      where: { token },
      include: { user: { include: { organization: true } } },
    });
    if (session && session.expiresAt >= new Date()) return session.user;
  }

  // Local testing only: DISABLE_AUTH → act as a dev user. Hard-gated to
  // non-production so production auth can never be bypassed via this flag.
  if (process.env.DISABLE_AUTH === "true" && process.env.NODE_ENV !== "production") {
    return getDevUser();
  }

  return null;
}

/**
 * Returns a stable local dev user so API routes work without login. Uses a real
 * DB user when the database is reachable; if the DB is DOWN, falls back to a
 * synthetic in-memory user so DB-free features (e.g. PDF parsing) still work.
 */
async function getDevUser(): Promise<UserWithOrg> {
  try {
    const existing = await db.user.findFirst({
      orderBy: { createdAt: "asc" },
      include: { organization: true },
    });
    if (existing) return existing;
    return await db.user.create({
      data: { phone: "+910000000000", name: "Local Dev" },
      include: { organization: true },
    });
  } catch {
    return {
      id: "local-dev-user",
      phone: "+910000000000",
      name: "Local Dev",
      email: null,
      role: "CLIENT",
      organizationId: null,
      organization: null,
      telegramChatId: null,
      telegramLinkToken: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as UserWithOrg;
  }
}

export type AuthUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
