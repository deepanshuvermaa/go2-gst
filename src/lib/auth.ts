import { cookies } from "next/headers";
import { db } from "./db";

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { token },
    include: { user: { include: { organization: true } } },
  });

  if (!session || session.expiresAt < new Date()) return null;
  return session.user;
}

export type AuthUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
