"use client";

import { useCallback, useEffect, useState } from "react";
import { IconTile } from "@/components/ui/icon-tile";
import type { IconName } from "@/components/ui/icon";
import { FEATURES, FEATURE_KEYS } from "@/lib/features";

type Role = "CLIENT" | "CA" | "ADMIN";
interface AdminUser {
  id: string; name: string | null; email: string | null; phone: string; role: Role; createdAt: string;
  suspendedAt: string | null; suspendReason: string | null; disabledFeatures: string[];
  captureLimitOverride: number | null; aiRequestLimitOverride: number | null;
  subscription: { planId: string; status: string } | null;
  _count: { transactions: number; sessions: number };
  superAdmin: boolean; usage: Record<string, number>; errorsThisWeek: number;
}
interface Activity {
  stats: { users: number; newUsers: number; pending: number; errorsToday: number; openFeedback: number };
  people: Record<string, string>;
  audit: { id: string; actorId: string | null; targetUserId: string | null; action: string; details: Record<string, unknown>; createdAt: string }[];
  errors: { id: string; event: string; source: string; route: string | null; method: string | null; userId: string | null; message: string | null; createdAt: string }[];
  feedback: { id: string; userId: string | null; page: string | null; rating: number | null; message: string; resolvedAt: string | null; createdAt: string }[];
  topErrors: { event: string; route: string | null; count: number }[];
  tests: { id: string; name: string; variants: { id: string; headline: string; views: number; refreshes: number; clicks: number; signups: number }[] }[];
}

const TABS = ["People", "Errors", "Feedback", "Headline tests", "Audit log"] as const;
type Tab = (typeof TABS)[number];

const ACTION_LABELS: Record<string, string> = {
  "user.add": "Added user", "user.approve": "Approved user", "access.revoke": "Revoked access", "access.restore": "Restored access",
  "sessions.revoke": "Signed out everywhere", "role.set": "Changed role", "features.set": "Changed features", "limits.set": "Changed limits",
  "feedback.resolve": "Resolved feedback",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const status = (u: AdminUser) => u.suspendReason === "PENDING_APPROVAL" ? "Waiting for approval" : u.suspendedAt ? "Access revoked" : "Active";

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("People");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadUsers = useCallback(async (q: string) => {
    const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`);
    if (res.ok) setUsers((await res.json()).users);
  }, []);
  const loadActivity = useCallback(async () => {
    const res = await fetch("/api/admin/activity");
    if (res.ok) setActivity(await res.json());
  }, []);

  useEffect(() => { void loadActivity(); }, [loadActivity]);
  useEffect(() => { const t = setTimeout(() => void loadUsers(query), 250); return () => clearTimeout(t); }, [query, loadUsers]);
  // Errors and feedback arrive while the page is open.
  useEffect(() => { const t = setInterval(() => void loadActivity(), 30_000); return () => clearInterval(t); }, [loadActivity]);

  async function call(url: string, method: string, body: unknown, done: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      setNotice(res.ok ? { ok: true, text: done } : { ok: false, text: data.error ?? "That did not work. Try again." });
      if (res.ok) await Promise.all([loadUsers(query), loadActivity()]);
      return res.ok;
    } finally {
      setBusy(false);
    }
  }
  const act = (userId: string, action: string, extra: Record<string, unknown>, done: string) =>
    call("/api/admin/users", "PATCH", { userId, action, ...extra }, done);

  const shown = onlyPending ? users.filter((u) => u.suspendReason === "PENDING_APPROVAL") : users;
  const s = activity?.stats;
  const person = (id: string | null) => (id ? activity?.people[id] ?? "Deleted user" : "System");

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-4">
        <IconTile name="users" size={52} />
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] md:text-[30px]">Admin console</h1>
          <p className="mt-1 text-[14px] text-[#5f635e]">People, access, real errors and feedback. Every change is recorded in the audit log.</p>
        </div>
      </header>

      <section aria-label="Overview" className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile icon="users" label="Accounts" value={s?.users} />
        <Tile icon="handshake" label="New in 24 hours" value={s?.newUsers} />
        <Tile icon="guide" label="Waiting for approval" value={s?.pending} onClick={() => { setTab("People"); setOnlyPending(true); }} />
        <Tile icon="audit" label="Errors in 24 hours" value={s?.errorsToday} onClick={() => setTab("Errors")} />
        <Tile icon="message" label="Open feedback" value={s?.openFeedback} onClick={() => setTab("Feedback")} />
      </section>

      <div role="tablist" aria-label="Admin sections" className="flex gap-1 overflow-x-auto rounded-[14px] bg-[#eceeeb] p-1">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`whitespace-nowrap rounded-[10px] px-4 py-2 text-[14px] font-medium ${tab === t ? "bg-white text-[#121212] shadow-sm" : "text-[#5f635e] hover:text-[#121212]"}`}>
            {t}
          </button>
        ))}
      </div>

      {notice && (
        <p role="status" className={`rounded-[12px] px-4 py-3 text-[14px] ${notice.ok ? "bg-[#e6f3ec] text-[#1e7f4f]" : "bg-[#fff1e8] text-[#c2410c]"}`}>{notice.text}</p>
      )}

      {tab === "People" && (
        <section className="space-y-4">
          <AddUser busy={busy} onAdd={(body) => call("/api/admin/users", "POST", body, "User added. They can sign in with that number now.")} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="sr-only" htmlFor="user-search">Search people</label>
            <input id="user-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, phone or email"
              className="h-10 min-w-[260px] flex-1 rounded-[10px] border border-[#e4e6e3] bg-white px-3 text-[14px] outline-none focus:border-[#121212]" />
            <label className="flex items-center gap-2 text-[14px]">
              <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} /> Only waiting for approval
            </label>
          </div>

          <div className="overflow-hidden rounded-[18px] border border-[#e4e6e3] bg-white">
            <table className="w-full text-left text-[14px]">
              <thead className="bg-[#f6f7f5] text-[12px] text-[#5f635e]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Person</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Role</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Status</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">This month</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Errors (7 days)</th>
                  <th className="px-4 py-2.5"><span className="sr-only">Manage</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceeeb]">
                {shown.map((u) => (
                  <UserRow key={u.id} user={u} open={openId === u.id} busy={busy} onToggle={() => setOpenId(openId === u.id ? null : u.id)} act={act} />
                ))}
                {!shown.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-[#5f635e]">No one matches.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "Errors" && activity && (
        <section className="grid gap-4 lg:grid-cols-[1fr_2fr]">
          <div className="rounded-[18px] border border-[#e4e6e3] bg-white p-4">
            <h2 className="mb-3 text-[15px] font-medium">Most frequent this week</h2>
            {activity.topErrors.length ? (
              <ul className="space-y-2">
                {activity.topErrors.map((e) => (
                  <li key={`${e.event}${e.route}`} className="flex items-center justify-between gap-3 rounded-[10px] bg-[#f6f7f5] px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">{e.event}</p>
                      <p className="truncate text-[12px] text-[#7c817b]">{e.route ?? "No route"}</p>
                    </div>
                    <span className="rounded-full bg-[#fff1e8] px-2 py-0.5 text-[12px] font-medium text-[#c2410c]">{e.count}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[14px] text-[#5f635e]">No errors this week.</p>}
          </div>
          <Table
            empty="No errors recorded."
            head={["When", "What", "Where", "Who"]}
            rows={activity.errors.map((e) => [
              when(e.createdAt),
              <span key="m"><span className="font-medium">{e.event}</span>{e.message && <span className="block text-[12px] text-[#7c817b]">{e.message}</span>}</span>,
              `${e.source === "client" ? "Browser" : "Server"} ${e.method ?? ""} ${e.route ?? ""}`.trim(),
              person(e.userId),
            ])}
          />
        </section>
      )}

      {tab === "Feedback" && activity && (
        <section className="space-y-3">
          {activity.feedback.map((f) => (
            <article key={f.id} className={`rounded-[16px] border border-[#e4e6e3] bg-white p-4 ${f.resolvedAt ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#7c817b]">
                <span>{person(f.userId)} · {f.page ?? "No page"} · {when(f.createdAt)}{f.rating ? ` · rated ${f.rating} of 5` : ""}</span>
                {f.resolvedAt ? <span className="text-[#1e7f4f]">Resolved</span> : (
                  <button disabled={busy} onClick={() => call("/api/admin/activity", "PATCH", { feedbackId: f.id }, "Marked as resolved.")} className="font-medium text-[#8a5a00]">Mark resolved</button>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-[14px]">{f.message}</p>
            </article>
          ))}
          {!activity.feedback.length && <p className="rounded-[16px] border border-[#e4e6e3] bg-white p-8 text-center text-[14px] text-[#5f635e]">No feedback yet. Users send it from Send feedback in the sidebar.</p>}
        </section>
      )}

      {tab === "Headline tests" && activity && (
        <section className="space-y-6">
          <p className="text-[14px] text-[#5f635e]">Each visitor is shown one headline at random and keeps it. Sign-ups count new accounts created after seeing that headline. Wait for a few hundred views per headline before picking a winner.</p>
          {activity.tests.map((test) => (
            <div key={test.id} className="space-y-2">
              <h2 className="text-[15px] font-semibold">{test.name}</h2>
              <Table
                empty="No visits yet."
                head={["Headline", "Views", "Refreshes", "Button clicks", "Click rate", "Sign-ups", "Sign-up rate"]}
                rows={test.variants.map((v) => {
                  const rate = (n: number) => (v.views ? `${((n / v.views) * 100).toFixed(1)}%` : "–");
                  return [<span key="h" className="block max-w-[340px]">{v.headline}</span>, v.views, v.refreshes, v.clicks, rate(v.clicks), v.signups, rate(v.signups)];
                })}
              />
            </div>
          ))}
        </section>
      )}

      {tab === "Audit log" && activity && (
        <Table
          empty="No admin actions yet."
          head={["When", "Admin", "Action", "Person", "Details"]}
          rows={activity.audit.map((a) => [
            when(a.createdAt), person(a.actorId), ACTION_LABELS[a.action] ?? a.action, a.targetUserId ? person(a.targetUserId) : "",
            <code key="d" className="text-[12px] text-[#5f635e]">{Object.keys(a.details ?? {}).length ? JSON.stringify(a.details) : ""}</code>,
          ])}
        />
      )}
    </div>
  );
}

function Tile({ icon, label, value, onClick }: { icon: IconName; label: string; value: number | undefined; onClick?: () => void }) {
  const body = (
    <>
      <IconTile name={icon} size={34} />
      <p className="mt-2 text-[26px] font-semibold tabular-nums leading-tight">{value ?? "–"}</p>
      <p className="text-[13px] text-[#5f635e]">{label}</p>
    </>
  );
  const cls = "rounded-[16px] border border-[#e4e6e3] bg-white p-4 text-left";
  return onClick ? <button onClick={onClick} className={`${cls} hover:border-[#c9ccc8]`}>{body}</button> : <div className={cls}>{body}</div>;
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  return (
    <div className="overflow-x-auto rounded-[18px] border border-[#e4e6e3] bg-white">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-[#f6f7f5] text-[12px] text-[#5f635e]">
          <tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-[#eceeeb]">
          {rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="px-4 py-2.5 align-top">{cell}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-4 py-10 text-center text-[#5f635e]">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function AddUser({ busy, onAdd }: { busy: boolean; onAdd: (body: { phone: string; name: string; role: Role }) => Promise<boolean> }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("CLIENT");
  return (
    <form
      onSubmit={async (e) => { e.preventDefault(); if (await onAdd({ phone, name, role })) { setPhone(""); setName(""); } }}
      className="flex flex-wrap items-end gap-3 rounded-[18px] border border-[#e4e6e3] bg-white p-4"
    >
      <label className="flex flex-col gap-1 text-[12px] text-[#5f635e]">Mobile number
        <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" inputMode="tel"
          className="h-10 w-[180px] rounded-[10px] border border-[#e4e6e3] px-3 text-[14px] text-[#121212] outline-none focus:border-[#121212]" />
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-[#5f635e]">Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
          className="h-10 w-[200px] rounded-[10px] border border-[#e4e6e3] px-3 text-[14px] text-[#121212] outline-none focus:border-[#121212]" />
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-[#5f635e]">Role
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="h-10 rounded-[10px] border border-[#e4e6e3] bg-white px-3 text-[14px] text-[#121212]">
          <option value="CLIENT">Business owner</option>
          <option value="CA">Accountant</option>
        </select>
      </label>
      <button disabled={busy} className="h-10 rounded-[10px] bg-[#F6B02A] px-4 text-[14px] font-medium text-[#121212] disabled:opacity-50">Add user</button>
    </form>
  );
}

function UserRow({ user: u, open, busy, onToggle, act }: {
  user: AdminUser; open: boolean; busy: boolean; onToggle: () => void;
  act: (userId: string, action: string, extra: Record<string, unknown>, done: string) => Promise<boolean>;
}) {
  const [disabled, setDisabled] = useState<string[]>(u.disabledFeatures);
  const [capture, setCapture] = useState(u.captureLimitOverride?.toString() ?? "");
  const [ai, setAi] = useState(u.aiRequestLimitOverride?.toString() ?? "");
  useEffect(() => { setDisabled(u.disabledFeatures); setCapture(u.captureLimitOverride?.toString() ?? ""); setAi(u.aiRequestLimitOverride?.toString() ?? ""); }, [u]);
  const st = status(u);
  const locked = u.superAdmin;

  return (
    <>
      <tr className={open ? "bg-[#f9faf8]" : ""}>
        <td className="px-4 py-3">
          <p className="font-medium">{u.name || "No name"}{u.superAdmin && <span className="ml-2 rounded-full bg-[#efeafd] px-2 py-0.5 text-[11px] text-[#5638b8]">Superadmin</span>}</p>
          <p className="text-[12px] text-[#7c817b]">{u.phone}{u.email ? ` · ${u.email}` : ""}</p>
        </td>
        <td className="hidden px-4 py-3 md:table-cell">
          <select aria-label={`Role for ${u.name || u.phone}`} disabled={busy || locked} value={u.role}
            onChange={(e) => act(u.id, "setRole", { role: e.target.value }, "Role updated.")}
            className="h-8 rounded-[8px] border border-[#e4e6e3] bg-white px-2 text-[13px] disabled:opacity-60">
            <option value="CLIENT">Business owner</option>
            <option value="CA">Accountant</option>
            <option value="ADMIN">Admin</option>
          </select>
        </td>
        <td className="hidden px-4 py-3 md:table-cell">
          <span className={`rounded-full px-2 py-0.5 text-[12px] ${st === "Active" ? "bg-[#e6f3ec] text-[#1e7f4f]" : st === "Access revoked" ? "bg-[#fff1e8] text-[#c2410c]" : "bg-[#fff7e6] text-[#b45309]"}`}>{st}</span>
        </td>
        <td className="hidden px-4 py-3 text-[13px] text-[#5f635e] lg:table-cell">
          {u.usage.CAPTURE ?? 0} scans · {u.usage.AI_REQUEST ?? 0} AI · {u.subscription?.planId ?? "trial"}
        </td>
        <td className="hidden px-4 py-3 lg:table-cell">
          <span className={u.errorsThisWeek ? "font-medium text-[#c2410c]" : "text-[#7c817b]"}>{u.errorsThisWeek}</span>
        </td>
        <td className="px-4 py-3 text-right">
          <button onClick={onToggle} aria-expanded={open} className="rounded-[8px] border border-[#e4e6e3] px-3 py-1.5 text-[13px] font-medium hover:bg-white">{open ? "Close" : "Manage"}</button>
        </td>
      </tr>
      {open && (
        <tr className="bg-[#f9faf8]">
          <td colSpan={6} className="px-4 pb-5 pt-1">
            {locked ? <p className="text-[13px] text-[#5f635e]">Superadmin accounts are set by SUPERADMIN_PHONES and cannot be changed here.</p> : (
              <div className="grid gap-5 lg:grid-cols-3">
                <div className="space-y-2">
                  <h3 className="text-[13px] font-medium">Access</h3>
                  {u.suspendedAt ? (
                    <button disabled={busy} onClick={() => act(u.id, "restoreAccess", {}, st === "Waiting for approval" ? "Approved. They can sign in now." : "Access restored.")}
                      className="block w-full rounded-[10px] bg-[#1e7f4f] px-3 py-2 text-[13px] font-medium text-white disabled:opacity-50">
                      {st === "Waiting for approval" ? "Approve account" : "Restore access"}
                    </button>
                  ) : (
                    <button disabled={busy} onClick={() => confirm(`Revoke access for ${u.name || u.phone}? They are signed out and cannot sign in until restored.`) && act(u.id, "revokeAccess", {}, "Access revoked.")}
                      className="block w-full rounded-[10px] border border-[#f2c9a8] bg-white px-3 py-2 text-[13px] font-medium text-[#c2410c] disabled:opacity-50">Revoke access</button>
                  )}
                  <button disabled={busy} onClick={() => act(u.id, "signOutEverywhere", {}, "Signed out on every device. Their next sign-in needs a new OTP.")}
                    className="block w-full rounded-[10px] border border-[#e4e6e3] bg-white px-3 py-2 text-[13px] font-medium disabled:opacity-50">Sign out everywhere</button>
                  <p className="text-[12px] text-[#7c817b]">Go2GST signs in with a one-time code, so there is no password to reset. Signing out everywhere ends {u._count.sessions} active session{u._count.sessions === 1 ? "" : "s"} and forces a fresh code.</p>
                  <p className="text-[12px] text-[#7c817b]">Joined {when(u.createdAt)} · {u._count.transactions} bills</p>
                </div>

                <div>
                  <h3 className="mb-2 text-[13px] font-medium">Features turned on</h3>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">
                    {FEATURE_KEYS.map((key) => (
                      <label key={key} className="flex items-center gap-2 text-[13px]">
                        <input type="checkbox" checked={!disabled.includes(key)}
                          onChange={(e) => setDisabled(e.target.checked ? disabled.filter((d) => d !== key) : [...disabled, key])} />
                        {FEATURES[key].label}
                      </label>
                    ))}
                  </div>
                  <button disabled={busy} onClick={() => act(u.id, "setFeatures", { disabledFeatures: disabled }, "Features updated.")}
                    className="mt-3 rounded-[10px] bg-[#121212] px-3 py-2 text-[13px] font-medium text-white disabled:opacity-50">Save features</button>
                </div>

                <div className="space-y-2">
                  <h3 className="text-[13px] font-medium">Monthly limits</h3>
                  <p className="text-[12px] text-[#7c817b]">Leave empty to use the plan limit.</p>
                  <label className="flex flex-col gap-1 text-[12px] text-[#5f635e]">Bill scans
                    <input value={capture} onChange={(e) => setCapture(e.target.value)} inputMode="numeric" placeholder="Plan limit"
                      className="h-9 rounded-[8px] border border-[#e4e6e3] bg-white px-3 text-[14px] text-[#121212]" />
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-[#5f635e]">AI answers
                    <input value={ai} onChange={(e) => setAi(e.target.value)} inputMode="numeric" placeholder="Plan limit"
                      className="h-9 rounded-[8px] border border-[#e4e6e3] bg-white px-3 text-[14px] text-[#121212]" />
                  </label>
                  <button disabled={busy} onClick={() => act(u.id, "setLimits", { captureLimit: capture, aiRequestLimit: ai }, "Limits updated.")}
                    className="rounded-[10px] bg-[#121212] px-3 py-2 text-[13px] font-medium text-white disabled:opacity-50">Save limits</button>
                </div>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
