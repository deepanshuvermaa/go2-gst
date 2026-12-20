"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PageIntro } from "@/components/page-intro";

interface AuditIssue {
  severity: "error" | "warning" | "info";
  type: string;
  message: string;
  transactionId?: string;
  vendorName?: string;
  invoiceNumber?: string;
  amount?: number;
}

interface MonthRow {
  month: string;
  income: number;
  expense: number;
  tax: number;
  itc: number;
  count: number;
}

interface VendorRow {
  gstin: string;
  name: string;
  total: number;
  count: number;
}

interface AuditData {
  summary: {
    totalTransactions: number;
    totalIncome: number;
    totalExpense: number;
    totalTaxPaid: number;
    totalITCEligible: number;
    netTaxLiability: number;
    healthScore: number;
    issueCount: { errors: number; warnings: number; info: number };
  };
  issues: AuditIssue[];
  monthly: MonthRow[];
  topVendors: VendorRow[];
  shield?: { healthScore: number; unclaimedItc: number | null; lateFeePaid: number; noticeRisk: boolean };
}

type Tab = "overview" | "issues" | "monthly" | "vendors";

const severityStyle = {
  error: "bg-[#fde8e8] text-[#c2410c] border-[#fca5a5]",
  warning: "bg-[#fef9c3] text-[#d97706] border-[#fcd34d]",
  info: "bg-[#eff6ff] text-[#8a5a00] border-[#93c5fd]",
};

const severityIcon = {
  error: "✕",
  warning: "!",
  info: "i",
};

const monthLabel = (m: string) => {
  const [y, mo] = m.split("-");
  return new Date(Number(y), Number(mo) - 1).toLocaleString("en-IN", { month: "short", year: "2-digit" });
};

export default function AuditPage() {
  const [data, setData] = useState<AuditData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("overview");
  const [issueFilter, setIssueFilter] = useState<"all" | "error" | "warning" | "info">("all");

  useEffect(() => {
    fetch("/api/audit")
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: "Summary" },
    { key: "issues", label: "What to fix" },
    { key: "monthly", label: "By month" },
    { key: "vendors", label: "Biggest suppliers" },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageIntro
        id="audit"
        title="Check my books"
        summary="We look through every bill for mistakes that cost you money: missing GST numbers, duplicate bills, tax that does not add up, and GST you cannot claim back. Fix the red ones first."
        steps={[
          "Open What to fix and start with the red items.",
          "Most fixes are on Bills and sales: correct the bill, or delete a duplicate.",
          "If a supplier has no GST number, ask them for it. Without it you cannot claim the GST back.",
        ]}
        question="What does my books check mean and how do I fix the problems?"
      />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-[60px] rounded-[10px] bg-[#fff6df] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data || data.summary.totalTransactions === 0) {
    return (
      <div className="space-y-5">
        <PageIntro
        id="audit"
        title="Check my books"
        summary="We look through every bill for mistakes that cost you money: missing GST numbers, duplicate bills, tax that does not add up, and GST you cannot claim back. Fix the red ones first."
        steps={[
          "Open What to fix and start with the red items.",
          "Most fixes are on Bills and sales: correct the bill, or delete a duplicate.",
          "If a supplier has no GST number, ask them for it. Without it you cannot claim the GST back.",
        ]}
        question="What does my books check mean and how do I fix the problems?"
      />
        <div className="bg-[#fff6df] rounded-[12px] p-8 text-center">
          <p className="text-[14px] text-[#5f635e]">Add a few bills and we will check them for mistakes.</p>
          <Link href="/scan" className="mt-3 inline-block text-[13px] font-medium text-[#8a5a00]">
            Scan a bill
          </Link>
        </div>
      </div>
    );
  }

  const { summary } = data;
  const healthColor =
    summary.healthScore >= 80 ? "#1e7f4f" : summary.healthScore >= 50 ? "#b45309" : "#c2410c";

  const filteredIssues =
    issueFilter === "all" ? data.issues : data.issues.filter((i) => i.severity === issueFilter);

  return (
    <div className="space-y-5">
      <PageIntro
        id="audit"
        title="Check my books"
        summary="We look through every bill for mistakes that cost you money: missing GST numbers, duplicate bills, tax that does not add up, and GST you cannot claim back. Fix the red ones first."
        steps={[
          "Open What to fix and start with the red items.",
          "Most fixes are on Bills and sales: correct the bill, or delete a duplicate.",
          "If a supplier has no GST number, ask them for it. Without it you cannot claim the GST back.",
        ]}
        question="What does my books check mean and how do I fix the problems?"
      />
      <p className="-mt-4 text-[13px] text-[#7c817b]">Based on {summary.totalTransactions} bills.</p>

      {data.shield && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-[12px] border border-[#e4e6e3] bg-white p-4">
            <p className="text-[12px] text-[#5f635e]">CA Audit Shield</p>
            <p className="mt-1 text-[20px] font-semibold">{data.shield.noticeRisk ? "Needs a look" : "Looks steady"}</p>
          </div>
          <div className="rounded-[12px] border border-[#e4e6e3] bg-white p-4">
            <p className="text-[12px] text-[#5f635e]">Credit in books</p>
            <p className="mt-1 text-[20px] font-semibold">{fmt(summary.totalITCEligible)}</p>
          </div>
          <div className="rounded-[12px] border border-[#e4e6e3] bg-white p-4">
            <p className="text-[12px] text-[#5f635e]">Share with your CA</p>
            <p className="mt-1 text-[14px]">Use Monthly summary so your CA sees the same bills and checks.</p>
          </div>
        </div>
      )}

      {/* Health score */}
      <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[12px] p-4 flex items-center gap-4">
        <div
          className="w-[56px] h-[56px] rounded-full flex items-center justify-center text-[18px] font-bold text-white shrink-0"
          style={{ backgroundColor: healthColor }}
        >
          {summary.healthScore}
        </div>
        <div className="flex-1">
          <p className="text-[14px] font-semibold text-[#121212]">Books score out of 100</p>
          <div className="flex gap-3 mt-1 text-[12px]">
            {summary.issueCount.errors > 0 && (
              <span className="text-[#c2410c]">{summary.issueCount.errors} to fix now</span>
            )}
            {summary.issueCount.warnings > 0 && (
              <span className="text-[#d97706]">{summary.issueCount.warnings} to check</span>
            )}
            {summary.issueCount.info > 0 && (
              <span className="text-[#8a5a00]">{summary.issueCount.info} tips</span>
            )}
            {summary.issueCount.errors === 0 && summary.issueCount.warnings === 0 && (
              <span className="text-[#1e7f4f]">Nothing serious to fix</span>
            )}
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 bg-[#fff6df] rounded-[10px] p-1">
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex-1 text-[12px] font-medium py-1.5 rounded-[7px] transition-all ${
              tab === key ? "bg-white text-[#8a5a00] shadow-sm" : "text-[#5f635e]"
            }`}
          >
            {label}
            {key === "issues" && data.issues.length > 0 && (
              <span className="ml-1 text-[10px] bg-[#c2410c] text-white rounded-full px-1">
                {data.issues.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: "You spent", value: fmt(summary.totalExpense), sub: `${summary.totalTransactions} bills` },
              { label: "GST on your bills", value: fmt(summary.totalTaxPaid), sub: "across all bills" },
              { label: "GST you can claim back", value: fmt(summary.totalITCEligible), sub: "reduces what you pay" },
              { label: "GST to pay", value: "See return", sub: "Open Monthly GST return. This page does not calculate the amount due." },
            ].map(({ label, value, sub }) => (
              <div key={label} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
                <p className="text-[11px] text-[#7c817b]">{label}</p>
                <p className="text-[16px] font-semibold text-[#121212] mt-0.5">{value}</p>
                <p className="text-[10px] text-[#7c817b] mt-0.5">{sub}</p>
              </div>
            ))}
          </div>

          {/* ITC reconciliation bar */}
          {summary.totalTaxPaid > 0 && (
            <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
              <p className="text-[12px] font-medium text-[#121212] mb-2">How much GST you get back</p>
              <div className="flex justify-between text-[11px] text-[#7c817b] mb-1">
                <span>{fmt(summary.totalITCEligible)} back</span>
                <span>
                  {Math.round((summary.totalITCEligible / summary.totalTaxPaid) * 100)}% of the GST you paid
                </span>
              </div>
              <div className="h-2 bg-[#e4e6e3] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1e7f4f] rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round((summary.totalITCEligible / summary.totalTaxPaid) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[10px] text-[#7c817b] mt-1">
                {fmt(summary.totalTaxPaid - summary.totalITCEligible)} you cannot claim (blocked by law, or the supplier has no GST number)
              </p>
            </div>
          )}

          {summary.totalIncome > 0 && (
            <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
              <p className="text-[12px] font-medium text-[#121212] mb-1">Money in and out</p>
              <div className="flex gap-4 text-[12px]">
                <div>
                  <span className="text-[#7c817b]">In </span>
                  <span className="font-semibold text-[#1e7f4f]">{fmt(summary.totalIncome)}</span>
                </div>
                <div>
                  <span className="text-[#7c817b]">Out </span>
                  <span className="font-semibold text-[#c2410c]">{fmt(summary.totalExpense)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Issues */}
      {tab === "issues" && (
        <div className="space-y-3">
          {/* Severity filter */}
          <div className="flex gap-1">
            {(["all", "error", "warning", "info"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setIssueFilter(f)}
                className={`text-[11px] px-2.5 py-1 rounded-[6px] font-medium transition-all ${
                  issueFilter === f ? "bg-[#F6B02A] text-[#121212]" : "bg-[#fff6df] text-[#5f635e]"
                }`}
              >
                {f === "all" ? `All (${data.issues.length})` : f === "error" ? `Fix now (${summary.issueCount.errors})` : f === "warning" ? `Check (${summary.issueCount.warnings})` : `Tips (${summary.issueCount.info})`}
              </button>
            ))}
          </div>

          {filteredIssues.length === 0 ? (
            <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-[10px] p-4 text-center">
              <p className="text-[13px] text-[#16a34a] font-medium">Nothing here. Well done.</p>
            </div>
          ) : (
            filteredIssues.map((issue, i) => (
              <div
                key={i}
                className={`border rounded-[10px] p-3 ${severityStyle[issue.severity]}`}
              >
                <div className="flex items-start gap-2">
                  <span className="text-[11px] font-bold w-4 h-4 rounded-full bg-current/20 flex items-center justify-center shrink-0 mt-0.5">
                    {severityIcon[issue.severity]}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-medium">{issue.message}</p>
                    {issue.transactionId && <Link href="/bills" className="mt-1 inline-block text-[11px] underline">Fix or delete on Bills and sales</Link>}
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {issue.vendorName && (
                        <span className="text-[10px] opacity-70">{issue.vendorName}</span>
                      )}
                      {issue.invoiceNumber && (
                        <span className="text-[10px] opacity-70">#{issue.invoiceNumber}</span>
                      )}
                      {issue.amount !== undefined && issue.amount > 0 && (
                        <span className="text-[10px] opacity-70">₹{Math.round(issue.amount).toLocaleString("en-IN")}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Monthly */}
      {tab === "monthly" && (
        <div className="space-y-2">
          {data.monthly.length === 0 ? (
            <p className="text-[13px] text-[#7c817b] text-center py-6">No bills with dates yet.</p>
          ) : (
            data.monthly.map((row) => (
              <div key={row.month} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[13px] font-semibold text-[#121212]">{monthLabel(row.month)}</p>
                  <span className="text-[11px] text-[#7c817b]">{row.count} bill{row.count !== 1 ? "s" : ""}</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
                  <div className="flex justify-between">
                    <span className="text-[#7c817b]">Spent</span>
                    <span className="font-medium text-[#121212]">{fmt(row.expense)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#7c817b]">GST on bills</span>
                    <span className="font-medium text-[#121212]">{fmt(row.tax)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#7c817b]">GST back</span>
                    <span className="font-medium text-[#1e7f4f]">{fmt(row.itc)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#7c817b]">GST owed</span>
                    <span className="font-medium text-[#c2410c]">{fmt(Math.max(0, row.tax - row.itc))}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Top Vendors */}
      {tab === "vendors" && (
        <div className="space-y-2">
          {data.topVendors.map((v, i) => (
            <div key={i} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3 flex items-center justify-between">
              <div>
                <p className="text-[13px] font-medium text-[#121212]">{v.name}</p>
                <p className="text-[10px] text-[#7c817b] font-mono mt-0.5">{v.gstin}</p>
                <p className="text-[11px] text-[#7c817b]">{v.count} bill{v.count !== 1 ? "s" : ""}</p>
              </div>
              <p className="text-[14px] font-semibold text-[#121212]">{fmt(v.total)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
