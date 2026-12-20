"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IconTile } from "@/components/ui/icon-tile";
import type { IconName } from "@/components/ui/icon";
import { askAssistant } from "@/components/tax-assistant";
import { LanguageToggle, usePlainLang } from "@/components/plain-language";
import { Why } from "@/components/why";
import { imsWindow } from "@/lib/tax-rules";

interface Transaction {
  id: string;
  sellerName: string | null;
  sellerGstin: string | null;
  grandTotal: string | null;
  invoiceDate: string | null;
  itcEligible: boolean | null;
}
interface Summary { totalExpenses: number; totalGST: number; itcClaimable: number; billCount: number }
interface Insight { severity: string; title: string; action: string; savingsAmount: number }
interface InsightsData { summary: { totalAtRisk: number; totalLost: number; topInsights: Insight[] } }
interface Onboarding {
  name: string | null;
  role: string;
  disabledFeatures: string[];
  steps: { business: boolean; firstBill: boolean; gstr2b: boolean; accountant: boolean; itr: boolean; assistant: boolean };
}

const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

type Step = { key: keyof Onboarding["steps"]; title: string; why: string; cta: string; href?: string; ask?: string; icon: IconName; feature?: string };

// The order a new business owner gets value fastest: one scanned bill shows the
// credit they can claim; everything else builds on that.
const STEPS: Step[] = [
  { key: "business", title: "Add your GSTIN", why: "Fills your returns and checks that bills are addressed to you.", cta: "Add business details", href: "/settings", icon: "settings" },
  { key: "firstBill", title: "Scan your first purchase bill", why: "Check the GST on the bill before matching it with GSTR-2B.", cta: "Scan a bill", href: "/scan", icon: "scan", feature: "scan" },
  { key: "gstr2b", title: "Match against GSTR-2B", why: "Find credit you are owed but your suppliers have not reported.", cta: "Upload GSTR-2B", href: "/reconciliation", icon: "reconciliation", feature: "reconciliation" },
  { key: "assistant", title: "Ask the tax assistant", why: "Get answers grounded in GST law and your own bills.", cta: "Ask a question", ask: "How much input tax credit can I claim this month?", icon: "ai", feature: "assistant" },
  { key: "accountant", title: "Connect your CA", why: "Share drafts for review instead of sending photos on WhatsApp.", cta: "Set up access", href: "/ca", icon: "handshake", feature: "accountant" },
  { key: "itr", title: "Prepare your income tax return", why: "Carry business income from your GST books into your ITR.", cta: "Start ITR", href: "/itr", icon: "itr", feature: "itr" },
];

const QUICK: { href: string; title: string; body: string; icon: IconName; feature: string }[] = [
  { href: "/scan", title: "Scan a bill", body: "Photo or PDF", icon: "scan", feature: "scan" },
  { href: "/reports", title: "Prepare returns", body: "GSTR-1 and 3B", icon: "reports", feature: "returns" },
  { href: "/reconciliation", title: "Match 2B", body: "Find missing credit", icon: "reconciliation", feature: "reconciliation" },
  { href: "/import", title: "Import data", body: "Tally XML or CSV", icon: "import", feature: "scan" },
  { href: "/leak-finder", title: "Find leaks", body: "Blocked GST", icon: "savings", feature: "bills" },
  { href: "/before-you-buy", title: "Before you buy", body: "Scan and check", icon: "calculator", feature: "itr" },
];

function nextDue(day: number) {
  const now = new Date();
  const due = new Date(now.getFullYear(), now.getMonth(), day);
  if (due < new Date(now.getFullYear(), now.getMonth(), now.getDate())) due.setMonth(due.getMonth() + 1);
  return { date: due, days: Math.round((due.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000) };
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p>Loading home…</p>}>
      <DashboardScreen />
    </Suspense>
  );
}

function DashboardScreen() {
  const unavailable = useSearchParams().get("unavailable");
  const lang = usePlainLang();
  const hi = lang === "hi";
  const [bills, setBills] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [insights, setInsights] = useState<InsightsData | null>(null);
  const [onboarding, setOnboarding] = useState<Onboarding | null>(null);
  const [hideGuide, setHideGuide] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [insightsFailed, setInsightsFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const load = async (path: string) => {
      const response = await fetch(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      if (!response.ok) throw new Error("Data unavailable");
      return response.json();
    };
    load("/api/transactions?limit=5&direction=EXPENSE").then((data) => {
      if (!data.summary) throw new Error("Summary unavailable");
      setBills(data.transactions);
      setSummary(data.summary);
    }).catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    load("/api/insights").then(setInsights).catch(() => { if (!controller.signal.aborted) setInsightsFailed(true); });
    load("/api/onboarding").then(setOnboarding).catch(() => {});
    try { setHideGuide(localStorage.getItem("go2gst:guide-hidden") === "1"); } catch { /* Storage may be disabled. */ }
    return () => controller.abort();
  }, [attempt]);

  const steps = STEPS.filter((s) => !s.feature || !onboarding?.disabledFeatures.includes(s.feature));
  const done = onboarding ? steps.filter((s) => onboarding.steps[s.key]).length : 0;
  const nextStep = onboarding ? steps.find((s) => !onboarding.steps[s.key]) : undefined;
  const firstName = onboarding?.name?.split(" ")[0];
  const gstr1 = nextDue(11);
  const gstr3b = nextDue(20);
  const ims = imsWindow();
  const quick = QUICK.filter((q) => !onboarding?.disabledFeatures.includes(q.feature));
  const loading = !summary;

  return (
    <div className="space-y-6">
      {unavailable && (
        <p role="status" className="rounded-[12px] border border-[#f2c9a8] bg-[#fff6ee] px-4 py-3 text-[14px] text-[#9a3412]">
          That section is turned off for your account. Contact your administrator if you need it.
        </p>
      )}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[14px] text-[#5f635e]">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.02em] md:text-[30px]">
            {firstName ? (hi ? `Namaste, ${firstName}` : `Good to see you, ${firstName}`) : (hi ? "Go2GST mein aapka swagat hai" : "Welcome to Go2GST")}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <LanguageToggle />
          {!onboarding?.disabledFeatures.includes("scan") && (
            <Link href="/scan" className="inline-flex items-center gap-2 rounded-[12px] bg-[#F6B02A] px-5 py-3 text-[14px] font-medium text-[#121212] shadow-[0_8px_20px_-8px_rgba(246,176,42,0.7)] hover:bg-[#e8a01c]">
              Scan a bill
            </Link>
          )}
        </div>
      </header>

      {/* First-run guide: always shows the single next step, and the full path. */}
      {onboarding && done < steps.length && !hideGuide && (
        <section aria-labelledby="guide-title" className="overflow-hidden rounded-[22px] bg-[#121212] text-white">
          <div className="grid gap-6 p-6 md:grid-cols-[1.1fr_1fr] md:p-8">
            <div className="flex flex-col">
              <div className="flex items-center justify-between gap-3">
                <h2 id="guide-title" className="text-[14px] text-white/70">Getting started · {done} of {steps.length} done</h2>
                <button onClick={() => { localStorage.setItem("go2gst:guide-hidden", "1"); setHideGuide(true); }} className="text-[13px] text-white/60 underline hover:text-white">Hide guide</button>
              </div>
              <div className="mt-3 h-1.5 rounded-full bg-white/15">
                <div className="h-full rounded-full bg-[#5fd49a] transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
              </div>
              {nextStep && (
                <div className="mt-6 flex flex-1 flex-col">
                  <IconTile name={nextStep.icon} size={56} />
                  <p className="mt-4 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{nextStep.title}</p>
                  <p className="mt-2 max-w-[420px] text-[15px] text-white/70">{nextStep.why}</p>
                  <div className="mt-6">
                    {nextStep.href ? (
                      <Link href={nextStep.href} className="inline-block rounded-[12px] bg-white px-5 py-3 text-[14px] font-medium text-[#121212] hover:bg-[#e7e9e6]">{nextStep.cta}</Link>
                    ) : (
                      <button onClick={() => askAssistant(nextStep.ask)} className="rounded-[12px] bg-white px-5 py-3 text-[14px] font-medium text-[#121212] hover:bg-[#e7e9e6]">{nextStep.cta}</button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <ol className="space-y-1.5">
              {steps.map((step, i) => {
                const complete = onboarding.steps[step.key];
                const current = step === nextStep;
                const content = (
                  <>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-medium ${complete ? "bg-[#5fd49a] text-[#0b3d24]" : current ? "bg-white text-[#121212]" : "bg-white/10 text-white/60"}`}>
                      {complete ? <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden><path d="m3 8.5 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" /></svg> : i + 1}
                    </span>
                    <span className={`text-[14px] ${complete ? "text-white/50 line-through" : "text-white"}`}>{step.title}</span>
                    <span className="sr-only">{complete ? "(done)" : ""}</span>
                  </>
                );
                const cls = `flex items-center gap-3 rounded-[12px] px-3 py-2.5 ${current ? "bg-white/10" : "hover:bg-white/5"}`;
                return (
                  <li key={step.key}>
                    {step.href ? <Link href={step.href} className={cls}>{content}</Link>
                      : <button onClick={() => askAssistant(step.ask)} className={`${cls} w-full text-left`}>{content}</button>}
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      )}

      {(loadFailed || insightsFailed) && <p role="alert" className="rounded-xl bg-[#fff6ee] p-4 text-sm text-[#9a3412]">
        {loadFailed ? "Purchase totals are unavailable." : "Credit reminders are unavailable."}{" "}
        <button className="underline" onClick={() => { setLoadFailed(false); setInsightsFailed(false); setAttempt((n) => n + 1); }}>Try again</button>
      </p>}
      {!loadFailed && (
      <section aria-label="All recorded purchases" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="savings" label={hi ? "Books mein credit" : "Money you can still claim"} value={summary ? fmt(summary.itcClaimable) : null} note="Confirm against GSTR-2B before claiming" why="GST on a business bill is yours only after the supplier reports it in GSTR-2B. CGST Act, Section 16(2)." />
        <Stat icon="coins" label={hi ? "Credit at risk" : "Money at risk"} value={insightsFailed ? "—" : insights ? fmt(insights.summary.totalAtRisk) : null} note="Needs action before it lapses" why="Missing GSTIN, blocked bills, or unmatched credit can cost you this amount." />
        <Stat icon="rupee" label="GST paid on purchases" value={summary ? fmt(summary.totalGST) : null} note={summary ? `${fmt(summary.totalExpenses)} spent` : ""} />
        <Stat icon="bills" label="Bills recorded" value={summary ? String(summary.billCount) : null} note="All purchases so far" />
      </section>)}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section aria-labelledby="quick-title">
            <h2 id="quick-title" className="mb-3 text-[16px] font-medium">Do something now</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {quick.map((q) => (
                <Link key={q.href} href={q.href} className="group rounded-[18px] border border-[#e4e6e3] bg-white p-4 transition-shadow hover:shadow-[0_10px_30px_-12px_rgba(18,18,18,0.18)]">
                  <IconTile name={q.icon} size={44} />
                  <p className="mt-3 text-[15px] font-medium">{q.title}</p>
                  <p className="text-[13px] text-[#7c817b]">{q.body}</p>
                </Link>
              ))}
            </div>
          </section>

          <section aria-labelledby="recent-title" className="rounded-[20px] border border-[#e4e6e3] bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="recent-title" className="text-[16px] font-medium">Recent bills</h2>
              {bills.length > 0 && <Link href="/bills" className="text-[13px] font-medium text-[#8a5a00]">See all bills</Link>}
            </div>
            {loadFailed ? <Link href="/bills" className="underline">Open Bills</Link> : loading ? (
              <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-[10px] bg-[#f4f5f3]" />)}</div>
            ) : bills.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <IconTile name="upload" size={52} />
                <p className="text-[15px] font-medium">Your bills will appear here</p>
                <p className="max-w-[340px] text-[14px] text-[#5f635e]">Scan a purchase bill, check the supplier and GST, then match it with GSTR-2B.</p>
                <Link href="/scan" className="mt-1 rounded-[10px] bg-[#F6B02A] px-4 py-2.5 text-[14px] font-medium text-[#121212]">Scan your first bill</Link>
              </div>
            ) : (
              <ul className="divide-y divide-[#eceeeb]">
                {bills.map((bill) => (
                  <li key={bill.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium">{bill.sellerName || "Unknown supplier"}</p>
                      <p className="text-[12px] text-[#7c817b]">{bill.invoiceDate ? new Date(bill.invoiceDate).toLocaleDateString("en-IN") : "No date"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {bill.itcEligible && <span className="rounded-full bg-[#e6f3ec] px-2 py-0.5 text-[11px] text-[#1e7f4f]">Credit eligible</span>}
                      {!bill.sellerGstin && <span className="rounded-full bg-[#fff1e8] px-2 py-0.5 text-[11px] text-[#c2410c]">No GSTIN</span>}
                      <span className="text-[14px] font-medium tabular-nums">{bill.grandTotal ? fmt(Number(bill.grandTotal)) : "—"}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section aria-labelledby="due-title" className="rounded-[20px] border border-[#e4e6e3] bg-white p-5">
            <div className="mb-4 flex items-center gap-3">
              <IconTile name="reports" size={36} />
              <h2 id="due-title" className="text-[16px] font-medium">Coming up</h2>
            </div>
            <ul className="space-y-3">
              {[{ name: "IMS / GSTR-2B", what: "Accept or reject supplier bills", date: new Date(ims.deadline.year, ims.deadline.month - 1, ims.deadline.day), days: ims.daysLeft }, { name: "GSTR-1", what: "Sales return", ...gstr1 }, { name: "GSTR-3B", what: "Tax payment and summary", ...gstr3b }].map((d) => (
                <li key={d.name} className="flex items-center justify-between gap-3 rounded-[12px] bg-[#f6f7f5] px-3 py-2.5">
                  <div>
                    <p className="text-[14px] font-medium">{d.name}</p>
                    <p className="text-[12px] text-[#7c817b]">{d.what} · due {d.date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${d.days <= 3 ? "bg-[#fff1e8] text-[#c2410c]" : d.days <= 7 ? "bg-[#fff7e6] text-[#b45309]" : "bg-[#e6f3ec] text-[#1e7f4f]"}`}>
                    {d.days === 0 ? "Today" : `${d.days} days`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-[#7c817b]">Monthly filer dates. QRMP filers have quarterly dates; ask the assistant for yours.</p>
          </section>

          <section aria-labelledby="tips-title" className="rounded-[20px] border border-[#e4e6e3] bg-white p-5">
            <div className="mb-3 flex items-center gap-3">
              <IconTile name="ai" size={36} />
              <h2 id="tips-title" className="text-[16px] font-medium">What to fix</h2>
            </div>
            {!insights || insightsFailed ? <p className="text-sm">{insightsFailed ? "Could not load reminders." : "Checking bills…"}</p> : insights.summary.topInsights.length ? (
              <ul className="space-y-3">
                {insights.summary.topInsights.slice(0, 4).map((tip, i) => (
                  <li key={i} className="flex gap-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tip.severity === "high" ? "bg-[#c2410c]" : tip.severity === "medium" ? "bg-[#b45309]" : "bg-[#F6B02A]"}`} />
                    <div>
                      <p className="text-[14px]">{tip.title}</p>
                      {tip.action && <p className="text-[12px] text-[#7c817b]">{tip.action}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-[#5f635e]">Nothing needs attention yet. As you add bills, Go2GST flags blocked credit, missing GSTINs and credit close to its deadline here.</p>
            )}
            <button onClick={() => askAssistant("What should I fix first to protect my input tax credit?")} className="mt-4 text-[13px] font-medium text-[#8a5a00]">Ask the assistant what to fix first</button>
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, note, why }: { icon: IconName; label: string; value: string | null; note: string; why?: string }) {
  return (
    <div className="rounded-[18px] border border-[#e4e6e3] bg-white p-4">
      <IconTile name={icon} size={36} />
      <p className="mt-3 text-[13px] text-[#5f635e]">{label}{why ? <Why>{why}</Why> : null}</p>
      {value === null ? <div className="mt-1 h-7 w-24 animate-pulse rounded bg-[#f4f5f3]" /> : <p className="mt-0.5 text-[24px] font-semibold tabular-nums tracking-tight">{value}</p>}
      <p className="text-[12px] text-[#7c817b]">{note}</p>
    </div>
  );
}
