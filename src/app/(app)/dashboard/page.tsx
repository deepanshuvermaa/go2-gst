"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui";

interface Transaction {
  id: string;
  sellerName: string | null;
  sellerGstin: string | null;
  grandTotal: string | null;
  totalCgst: string | null;
  totalSgst: string | null;
  totalIgst: string | null;
  invoiceDate: string | null;
  category: string | null;
  itcEligible: boolean | null;
  documentType: string;
}

interface Summary {
  totalExpenses: number;
  totalGST: number;
  itcClaimable: number;
  billCount: number;
}

interface Insight {
  type: string;
  severity: string;
  title: string;
  explanation: string;
  action: string;
  savingsAmount: number;
}

interface InsightsData {
  summary: { totalSaved: number; totalAtRisk: number; totalLost: number; topInsights: Insight[] };
  scheme: { recommendedScheme: string; annualSavings: number; reason: string } | null;
}

export default function DashboardPage() {
  const [bills, setBills] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<Summary>({ totalExpenses: 0, totalGST: 0, itcClaimable: 0, billCount: 0 });
  const [insights, setInsights] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const [txRes, insRes] = await Promise.all([
          fetch(`/api/transactions?limit=5`),
          fetch(`/api/insights`),
        ]);
        if (txRes.ok) {
          const data = await txRes.json();
          setBills(data.transactions || []);
          if (data.summary) setSummary(data.summary);
        }
        if (insRes.ok) {
          setInsights(await insRes.json());
        }
      } catch { /* silent */ }
      setLoading(false);
    }
    fetchData();
  }, []);

  const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Dashboard</h1>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-[80px] rounded-[12px] bg-[#eef2fb] animate-pulse" />
          ))}
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-[60px] rounded-[10px] bg-[#eef2fb] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Dashboard</h1>
        <Link href="/scan" className="h-[34px] px-4 bg-[#3b5bdb] text-white text-[13px] font-medium rounded-[8px] inline-flex items-center hover:bg-[#4c6ef5] transition-colors">
          + Scan Bill
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4">
          <p className="text-[11px] font-medium text-[#94a3b8] uppercase tracking-wide">Total Expenses</p>
          <p className="text-[20px] font-semibold text-[#1a1a2e] mt-1 tabular-nums">{fmt(summary.totalExpenses)}</p>
        </div>
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4">
          <p className="text-[11px] font-medium text-[#94a3b8] uppercase tracking-wide">GST Paid</p>
          <p className="text-[20px] font-semibold text-[#1a1a2e] mt-1 tabular-nums">{fmt(summary.totalGST)}</p>
        </div>
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4">
          <p className="text-[11px] font-medium text-[#22c55e] uppercase tracking-wide">ITC Claimable</p>
          <p className="text-[20px] font-semibold text-[#22c55e] mt-1 tabular-nums">{fmt(summary.itcClaimable)}</p>
        </div>
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4">
          <p className="text-[11px] font-medium text-[#94a3b8] uppercase tracking-wide">Bills</p>
          <p className="text-[20px] font-semibold text-[#1a1a2e] mt-1 tabular-nums">{summary.billCount}</p>
        </div>
      </div>

      {/* Tax Intelligence */}
      {insights && (insights.summary.totalAtRisk > 0 || insights.summary.totalLost > 0 || insights.scheme?.annualSavings) && (
        <div className="bg-gradient-to-br from-[#3b5bdb]/5 to-[#4c6ef5]/5 border border-[#3b5bdb]/20 rounded-[12px] p-4 space-y-3">
          <h2 className="text-[14px] font-semibold text-[#3b5bdb] flex items-center gap-1.5">💡 Your Tax Intelligence</h2>

          <div className="grid grid-cols-3 gap-2">
            {insights.summary.totalAtRisk > 0 && (
              <div className="bg-[#fcfcfc] rounded-[8px] p-2.5 text-center">
                <p className="text-[10px] text-[#ef4444] font-medium uppercase">At Risk</p>
                <p className="text-[16px] font-bold text-[#ef4444] tabular-nums">₹{Math.round(insights.summary.totalAtRisk).toLocaleString("en-IN")}</p>
              </div>
            )}
            {insights.summary.totalLost > 0 && (
              <div className="bg-[#fcfcfc] rounded-[8px] p-2.5 text-center">
                <p className="text-[10px] text-[#94a3b8] font-medium uppercase">Lost (no GSTIN)</p>
                <p className="text-[16px] font-bold text-[#94a3b8] tabular-nums">₹{Math.round(insights.summary.totalLost).toLocaleString("en-IN")}</p>
              </div>
            )}
            {insights.scheme && insights.scheme.annualSavings > 0 && (
              <div className="bg-[#fcfcfc] rounded-[8px] p-2.5 text-center">
                <p className="text-[10px] text-[#22c55e] font-medium uppercase">Scheme Switch</p>
                <p className="text-[16px] font-bold text-[#22c55e] tabular-nums">₹{Math.round(insights.scheme.annualSavings).toLocaleString("en-IN")}/yr</p>
              </div>
            )}
          </div>

          {insights.summary.topInsights.length > 0 && (
            <div className="space-y-1.5">
              {insights.summary.topInsights.slice(0, 3).map((tip, i) => (
                <div key={i} className="flex items-start gap-2 text-[12px]">
                  <span className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                    tip.severity === "high" ? "bg-[#ef4444]" : tip.severity === "medium" ? "bg-[#f59e0b]" : "bg-[#3b5bdb]"
                  }`} />
                  <span className="text-[#4a5568]">{tip.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recent Bills */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[15px] font-semibold text-[#1a1a2e]">Recent Bills</h2>
          <Link href="/bills" className="text-[12px] font-medium text-[#3b5bdb]">View all →</Link>
        </div>

        {bills.length === 0 ? (
          <div className="bg-[#eef2fb] rounded-[12px] p-8 text-center">
            <p className="text-[14px] text-[#4a5568]">No bills yet. Scan your first bill to get started.</p>
            <Link href="/scan" className="mt-3 inline-block text-[13px] font-medium text-[#3b5bdb]">Scan a bill →</Link>
          </div>
        ) : (
          <div className="space-y-2">
            {bills.slice(0, 5).map((bill) => (
              <div key={bill.id} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3 flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-[#1a1a2e] truncate">{bill.sellerName || "Unknown"}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] text-[#94a3b8]">{bill.invoiceDate ? new Date(bill.invoiceDate).toLocaleDateString("en-IN") : "—"}</span>
                    {bill.category && <Badge variant="muted">{bill.category}</Badge>}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-semibold text-[#1a1a2e] tabular-nums">{bill.grandTotal ? fmt(Number(bill.grandTotal)) : "—"}</p>
                  {bill.itcEligible && <Badge variant="success">ITC</Badge>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
