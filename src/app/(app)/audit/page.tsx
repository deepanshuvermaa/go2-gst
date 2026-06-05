"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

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
}

type Tab = "overview" | "issues" | "monthly" | "vendors";

const severityStyle = {
  error: "bg-[#fde8e8] text-[#ef4444] border-[#fca5a5]",
  warning: "bg-[#fef9c3] text-[#d97706] border-[#fcd34d]",
  info: "bg-[#eff6ff] text-[#3b5bdb] border-[#93c5fd]",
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
    { key: "overview", label: "Overview" },
    { key: "issues", label: "Issues" },
    { key: "monthly", label: "Monthly" },
    { key: "vendors", label: "Top Vendors" },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Audit</h1>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-[60px] rounded-[10px] bg-[#eef2fb] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data || data.summary.totalTransactions === 0) {
    return (
      <div className="space-y-5">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Audit</h1>
        <div className="bg-[#eef2fb] rounded-[12px] p-8 text-center">
          <p className="text-[14px] text-[#4a5568]">No transactions to audit yet.</p>
          <Link href="/scan" className="mt-3 inline-block text-[13px] font-medium text-[#3b5bdb]">
            Scan bills to begin →
          </Link>
        </div>
      </div>
    );
  }

  const { summary } = data;
  const healthColor =
    summary.healthScore >= 80 ? "#22c55e" : summary.healthScore >= 50 ? "#f59e0b" : "#ef4444";

  const filteredIssues =
    issueFilter === "all" ? data.issues : data.issues.filter((i) => i.severity === issueFilter);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Audit</h1>
        <p className="text-[12px] text-[#94a3b8] mt-0.5">
          Accounting health check across {summary.totalTransactions} transactions.
        </p>
      </div>

      {/* Health score */}
      <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 flex items-center gap-4">
        <div
          className="w-[56px] h-[56px] rounded-full flex items-center justify-center text-[18px] font-bold text-white shrink-0"
          style={{ backgroundColor: healthColor }}
        >
          {summary.healthScore}
        </div>
        <div className="flex-1">
          <p className="text-[14px] font-semibold text-[#1a1a2e]">Health Score</p>
          <div className="flex gap-3 mt-1 text-[12px]">
            {summary.issueCount.errors > 0 && (
              <span className="text-[#ef4444]">{summary.issueCount.errors} error{summary.issueCount.errors !== 1 ? "s" : ""}</span>
            )}
            {summary.issueCount.warnings > 0 && (
              <span className="text-[#d97706]">{summary.issueCount.warnings} warning{summary.issueCount.warnings !== 1 ? "s" : ""}</span>
            )}
            {summary.issueCount.info > 0 && (
              <span className="text-[#3b5bdb]">{summary.issueCount.info} info</span>
            )}
            {summary.issueCount.errors === 0 && summary.issueCount.warnings === 0 && (
              <span className="text-[#22c55e]">No critical issues</span>
            )}
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 bg-[#eef2fb] rounded-[10px] p-1">
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex-1 text-[12px] font-medium py-1.5 rounded-[7px] transition-all ${
              tab === key ? "bg-white text-[#3b5bdb] shadow-sm" : "text-[#4a5568]"
            }`}
          >
            {label}
            {key === "issues" && data.issues.length > 0 && (
              <span className="ml-1 text-[10px] bg-[#ef4444] text-white rounded-full px-1">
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
              { label: "Total Expense", value: fmt(summary.totalExpense), sub: `${summary.totalTransactions} bills` },
              { label: "GST Paid", value: fmt(summary.totalTaxPaid), sub: "across all bills" },
              { label: "ITC Eligible", value: fmt(summary.totalITCEligible), sub: "claimable input tax" },
              { label: "Net Tax Liability", value: fmt(Math.max(0, summary.netTaxLiability)), sub: summary.netTaxLiability < 0 ? "ITC exceeds tax" : "after ITC offset" },
            ].map(({ label, value, sub }) => (
              <div key={label} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3">
                <p className="text-[11px] text-[#94a3b8]">{label}</p>
                <p className="text-[16px] font-semibold text-[#1a1a2e] mt-0.5">{value}</p>
                <p className="text-[10px] text-[#94a3b8] mt-0.5">{sub}</p>
              </div>
            ))}
          </div>

          {/* ITC reconciliation bar */}
          {summary.totalTaxPaid > 0 && (
            <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3">
              <p className="text-[12px] font-medium text-[#1a1a2e] mb-2">ITC Recovery Rate</p>
              <div className="flex justify-between text-[11px] text-[#94a3b8] mb-1">
                <span>{fmt(summary.totalITCEligible)} eligible</span>
                <span>
                  {Math.round((summary.totalITCEligible / summary.totalTaxPaid) * 100)}% of total GST paid
                </span>
              </div>
              <div className="h-2 bg-[#e2e8f0] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#22c55e] rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round((summary.totalITCEligible / summary.totalTaxPaid) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[10px] text-[#94a3b8] mt-1">
                {fmt(summary.totalTaxPaid - summary.totalITCEligible)} in blocked / ineligible ITC
              </p>
            </div>
          )}

          {summary.totalIncome > 0 && (
            <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3">
              <p className="text-[12px] font-medium text-[#1a1a2e] mb-1">Revenue vs Expense</p>
              <div className="flex gap-4 text-[12px]">
                <div>
                  <span className="text-[#94a3b8]">Income </span>
                  <span className="font-semibold text-[#22c55e]">{fmt(summary.totalIncome)}</span>
                </div>
                <div>
                  <span className="text-[#94a3b8]">Expense </span>
                  <span className="font-semibold text-[#ef4444]">{fmt(summary.totalExpense)}</span>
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
                  issueFilter === f ? "bg-[#3b5bdb] text-white" : "bg-[#eef2fb] text-[#4a5568]"
                }`}
              >
                {f === "all" ? `All (${data.issues.length})` : f === "error" ? `Errors (${summary.issueCount.errors})` : f === "warning" ? `Warnings (${summary.issueCount.warnings})` : `Info (${summary.issueCount.info})`}
              </button>
            ))}
          </div>

          {filteredIssues.length === 0 ? (
            <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-[10px] p-4 text-center">
              <p className="text-[13px] text-[#16a34a] font-medium">No issues found in this category.</p>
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
            <p className="text-[13px] text-[#94a3b8] text-center py-6">No dated transactions.</p>
          ) : (
            data.monthly.map((row) => (
              <div key={row.month} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[13px] font-semibold text-[#1a1a2e]">{monthLabel(row.month)}</p>
                  <span className="text-[11px] text-[#94a3b8]">{row.count} bill{row.count !== 1 ? "s" : ""}</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">Expense</span>
                    <span className="font-medium text-[#1a1a2e]">{fmt(row.expense)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">GST paid</span>
                    <span className="font-medium text-[#1a1a2e]">{fmt(row.tax)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">ITC eligible</span>
                    <span className="font-medium text-[#22c55e]">{fmt(row.itc)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">Net liability</span>
                    <span className="font-medium text-[#ef4444]">{fmt(Math.max(0, row.tax - row.itc))}</span>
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
            <div key={i} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3 flex items-center justify-between">
              <div>
                <p className="text-[13px] font-medium text-[#1a1a2e]">{v.name}</p>
                <p className="text-[10px] text-[#94a3b8] font-mono mt-0.5">{v.gstin}</p>
                <p className="text-[11px] text-[#94a3b8]">{v.count} transaction{v.count !== 1 ? "s" : ""}</p>
              </div>
              <p className="text-[14px] font-semibold text-[#1a1a2e]">{fmt(v.total)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
