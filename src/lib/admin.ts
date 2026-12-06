import { Prisma } from "@prisma/client";
import { db } from "./db";
import { getAdminAuth } from "./firebase-admin";
import { FEATURE_KEYS, isFeatureKey, isSuperAdminPhone } from "./features";
import { normalizeClientPhone } from "./ca-portal";
import { EXPERIMENTS } from "./experiments";

type Actor = { id: string; phone: string; role: string };
export class AdminActionError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const audit = (tx: Prisma.TransactionClient, actorId: string, targetUserId: string | null, action: string, details: Prisma.InputJsonValue = {}) =>
  tx.adminAuditLog.create({ data: { actorId, targetUserId, action, details } });

export async function listUsers(query: string) {
  const q = query.trim().slice(0, 80);
  const users = await db.user.findMany({
    where: q ? { OR: [{ phone: { contains: q } }, { name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true, name: true, email: true, phone: true, role: true, createdAt: true, suspendedAt: true, suspendReason: true,
      disabledFeatures: true, captureLimitOverride: true, aiRequestLimitOverride: true, trialStartedAt: true,
      subscription: { select: { planId: true, status: true } },
      _count: { select: { transactions: true, sessions: true } },
    },
  });
  const ids = users.map(({ id }) => id);
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [usage, errors] = await Promise.all([
    db.usageCounter.findMany({ where: { userId: { in: ids }, periodStart: { gte: monthStart } } }),
    db.errorEvent.groupBy({ by: ["userId"], where: { userId: { in: ids }, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, _count: true }),
  ]);
  return users.map((user) => ({
    ...user,
    superAdmin: isSuperAdminPhone(user.phone),
    usage: Object.fromEntries(usage.filter((u) => u.userId === user.id).map((u) => [u.resource, u.used])),
    errorsThisWeek: errors.find((e) => e.userId === user.id)?._count ?? 0,
  }));
}

export async function addUser(actor: Actor, input: { phone?: unknown; name?: unknown; role?: unknown }) {
  const phone = normalizeClientPhone(input.phone);
  if (!phone) throw new AdminActionError("Enter a valid mobile number");
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) || null : null;
  const role = input.role === "CA" ? "CA" : "CLIENT";
  return db.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { phone } })) throw new AdminActionError("An account with this number already exists", 409);
    // The person claims this account the first time they sign in with this number.
    const user = await tx.user.create({ data: { phone, name, role }, select: { id: true, phone: true, name: true, role: true } });
    await audit(tx, actor.id, user.id, "user.add", { role });
    return user;
  });
}

export async function applyAction(actor: Actor, body: Record<string, unknown>) {
  const userId = typeof body.userId === "string" ? body.userId : "";
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) throw new AdminActionError("User not found", 404);
  const actorIsSuper = isSuperAdminPhone(actor.phone);
  if (isSuperAdminPhone(target.phone) && target.id !== actor.id) throw new AdminActionError("Superadmin accounts cannot be changed here", 403);
  if (target.role === "ADMIN" && !actorIsSuper && target.id !== actor.id) throw new AdminActionError("Only a superadmin can change another admin", 403);

  switch (body.action) {
    case "signOutEverywhere":
    case "revokeAccess": {
      const revoke = body.action === "revokeAccess";
      if (revoke && target.id === actor.id) throw new AdminActionError("You cannot revoke your own access");
      await db.$transaction(async (tx) => {
        await tx.session.deleteMany({ where: { userId } });
        if (revoke) {
          const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 200) : "REVOKED";
          await tx.user.update({ where: { id: userId }, data: { suspendedAt: new Date(), suspendReason: reason } });
        }
        await audit(tx, actor.id, userId, revoke ? "access.revoke" : "sessions.revoke");
      });
      // Also invalidates Firebase refresh tokens so the next sign-in needs a fresh OTP.
      if (target.firebaseUid) await getAdminAuth().revokeRefreshTokens(target.firebaseUid).catch(() => undefined);
      return;
    }
    case "restoreAccess":
      await db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { suspendedAt: null, suspendReason: null } });
        await audit(tx, actor.id, userId, target.suspendReason === "PENDING_APPROVAL" ? "user.approve" : "access.restore");
      });
      return;
    case "setRole": {
      const role = body.role;
      if (role !== "CLIENT" && role !== "CA" && role !== "ADMIN") throw new AdminActionError("Unknown role");
      if (target.id === actor.id) throw new AdminActionError("You cannot change your own role");
      if ((role === "ADMIN" || target.role === "ADMIN") && !actorIsSuper) throw new AdminActionError("Only a superadmin can grant or remove admin", 403);
      await db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { role } });
        await audit(tx, actor.id, userId, "role.set", { from: target.role, to: role });
      });
      return;
    }
    case "setFeatures": {
      if (!Array.isArray(body.disabledFeatures)) throw new AdminActionError("Send the list of features to turn off");
      const disabled = [...new Set(body.disabledFeatures.filter(isFeatureKey))]
        .sort((a, b) => FEATURE_KEYS.indexOf(a) - FEATURE_KEYS.indexOf(b));
      await db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { disabledFeatures: disabled } });
        await audit(tx, actor.id, userId, "features.set", { disabled });
      });
      return;
    }
    case "setLimits": {
      const limit = (value: unknown) => {
        if (value === null || value === "" || value === undefined) return null;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new AdminActionError("Limits must be whole numbers from 0 to 1,000,000");
        return n;
      };
      const captureLimitOverride = limit(body.captureLimit);
      const aiRequestLimitOverride = limit(body.aiRequestLimit);
      await db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { captureLimitOverride, aiRequestLimitOverride } });
        await audit(tx, actor.id, userId, "limits.set", { captureLimitOverride, aiRequestLimitOverride });
      });
      return;
    }
    default:
      throw new AdminActionError("Unknown action");
  }
}

export async function getActivity() {
  const day = new Date(Date.now() - 86_400_000);
  const [audit, errors, feedback, errorsByEvent, users, newUsers, pending, errorsToday, experiment] = await Promise.all([
    db.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.errorEvent.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    db.feedback.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.errorEvent.groupBy({
      by: ["event", "route"], where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
      _count: { _all: true }, orderBy: { _count: { event: "desc" } }, take: 10,
    }),
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: day } } }),
    db.user.count({ where: { suspendReason: "PENDING_APPROVAL" } }),
    db.errorEvent.count({ where: { createdAt: { gte: day } } }),
    db.experimentEvent.groupBy({ by: ["experiment", "variant", "event"], where: { experiment: { in: Object.values(EXPERIMENTS).map((e) => e.id) } }, _count: { _all: true } }),
  ]);
  const count = (test: string, variant: string, event: string) =>
    experiment.find((e) => e.experiment === test && e.variant === variant && e.event === event)?._count._all ?? 0;
  const ids = [...new Set([...audit.flatMap((a) => [a.actorId, a.targetUserId]), ...errors.map((e) => e.userId), ...feedback.map((f) => f.userId)]
    .filter((id): id is string => !!id))];
  const people = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true } });
  return {
    stats: { users, newUsers, pending, errorsToday, openFeedback: await db.feedback.count({ where: { resolvedAt: null } }) },
    people: Object.fromEntries(people.map((p) => [p.id, p.name || p.phone])),
    audit, errors, feedback,
    topErrors: errorsByEvent.map((e) => ({ event: e.event, route: e.route, count: e._count._all })),
    tests: Object.values(EXPERIMENTS).map((test) => ({
      id: test.id, name: test.name,
      variants: test.variants.map((v) => ({
        id: v.id, headline: `${v.lead} ${v.punch}`, views: count(test.id, v.id, "view"), refreshes: count(test.id, v.id, "refresh"),
        clicks: count(test.id, v.id, "cta"), signups: count(test.id, v.id, "signup"),
      })),
    })),
  };
}

export async function resolveFeedback(actor: Actor, id: unknown) {
  if (typeof id !== "string") throw new AdminActionError("Missing feedback id");
  await db.$transaction(async (tx) => {
    const updated = await tx.feedback.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date() } });
    if (!updated.count) throw new AdminActionError("Feedback not found or already resolved", 404);
    await audit(tx, actor.id, null, "feedback.resolve", { id });
  });
}
