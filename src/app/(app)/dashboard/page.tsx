"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { Icon } from "@/components/ui/icon";

interface Transaction {
  id: string;
  sellerName: string | null;
  sellerGstin: string | null;
  grandTotal: string | null;
  invoiceDate: string | null;
  category: string | null;
  itcEligible: boolean | null;
  documentType: string;
}

interface Summary { totalExpenses: number; totalGST: number; itcClaimable: number; billCount: number }

interface Insight { type: string; severity: string; title: string; explanation: string; action: string; savingsAmount: number }

interface InsightsData {
  summary: { totalSaved: number; totalAtRisk: number; totalLost: number; topInsights: Insight[] };
  scheme: { recommendedScheme: string; annualSavings: number; reason: string } | null;
  perBill: { txId: string; insights: Insight[] }[];
}

export default function DashboardPage() {
  const [bills, setBills] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<Summary>({ totalExpenses: 0, totalGST: 0, itcClaimable: 0, billCount: 0 });
  const [insights, setInsights] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetch(`/api/transactions?limit=5`), fetch(`/api/insights`)])
      .then(async ([txRes, insRes]) => {
        if (txRes.ok) { const d = await txRes.json(); setBills(d.transactions || []); if (d.summary) setSummary(d.summary); }
        if (insRes.ok) setInsights(await insRes.json());
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

  // Filing deadlines
  const now = new Date();
  const currentMonth = now.getMonth(); // 0-indexed
  const currentYear = now.getFullYear();
  const gstr3bDue = new Date(currentYear, currentMonth, 20);
  const gstr1Due = new Date(currentYear, currentMonth, 11);
  if (gstr3bDue < now) gstr3bDue.setMonth(gstr3bDue.getMonth() + 1);
  if (gstr1Due < now) gstr1Due.setMonth(gstr1Due.getMonth() + 1);
  const daysTo3B = Math.ceil((gstr3bDue.getTime() - now.getTime()) / 86400000);
  const daysTo1 = Math.ceil((gstr1Due.getTime() - now.getTime()) / 86400000);

  // ITC expiry check
  const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const itcDeadline = new Date(fy + 1, 10, 30);
  const daysToExpiry = Math.ceil((itcDeadline.getTime() - now.getTime()) / 86400000);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="flex items-center gap-2 text-[22px] font-semibold text-[#1a1a2e]"><Icon name="dashboard" size={22} className="text-[#3b5bdb]" />Dashboard</h1>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-[80px] rounded-[12px] bg-[#eef2fb] animate-pulse" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <h1 className="flex items-center gap-2 text-[22px] font-semibold text-[#1a1a2e]"><Icon name="dashboard" size={22} className="text-[#3b5bdb]" />Dashboard</h1>
        <Link href="/scan" className="h-[34px] px-4 bg-[#3b5bdb] text-white text-[13px] font-medium rounded-[8px] inline-flex items-center hover:bg-[#4c6ef5] transition-colors">+ Scan Bill</Link>
      </div>

      {/* Money Saved Banner */}
      {summary.itcClaimable > 0 && (
        <div className="bg-gradient-to-r from-[#22c55e]/10 to-[#22c55e]/5 border border-[#22c55e]/20 rounded-[12px] p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-[#22c55e] uppercase tracking-wide">Money Saved with Go2GST</p>
              <p className="text-[24px] font-bold text-[#22c55e] tabular-nums mt-0.5">{fmt(summary.itcClaimable)}</p>
              <p className="text-[12px] text-[#4a5568] mt-0.5">ITC correctly tracked & claimed</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-[#94a3b8] uppercase">Without Go2GST</p>
              <p className="text-[14px] font-semibold text-[#ef4444] line-through tabular-nums">{fmt(summary.itcClaimable + (insights?.summary.totalLost || 0))}</p>
              <p className="text-[10px] text-[#94a3b8]">would be lost</p>
            </div>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-3">
          <p className="text-[10px] font-medium text-[#94a3b8] uppercase">Expenses</p>
          <p className="text-[18px] font-semibold text-[#1a1a2e] mt-0.5 tabular-nums">{fmt(summary.totalExpenses)}</p>
        </div>
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-3">
          <p className="text-[10px] font-medium text-[#94a3b8] uppercase">GST Paid</p>
          <p className="text-[18px] font-semibold text-[#1a1a2e] mt-0.5 tabular-nums">{fmt(summary.totalGST)}</p>
        </div>
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-3">
          <p className="text-[10px] font-medium text-[#22c55e] uppercase">ITC Claimed</p>
          <p className="text-[18px] font-semibold text-[#22c55e] mt-0.5 tabular-nums">{fmt(summary.itcClaimable)}</p>
        </div>
        <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-3">
          <p className="text-[10px] font-medium text-[#94a3b8] uppercase">Bills</p>
          <p className="text-[18px] font-semibold text-[#1a1a2e] mt-0.5 tabular-nums">{summary.billCount}</p>
        </div>
      </div>

      {/* Filing Deadlines */}
      <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4">
        <h2 className="text-[13px] font-semibold text-[#1a1a2e] mb-2">📅 Filing Deadlines</h2>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${daysTo1 <= 3 ? "bg-[#ef4444]" : daysTo1 <= 7 ? "bg-[#f59e0b]" : "bg-[#22c55e]"}`} />
              <span className="text-[12px] text-[#4a5568]">GSTR-1 (Outward supplies)</span>
            </div>
            <div className="text-right">
              <span className={`text-[12px] font-semibold ${daysTo1 <= 3 ? "text-[#ef4444]" : "text-[#1a1a2e]"}`}>{daysTo1} days</span>
              <span className="text-[10px] text-[#94a3b8] ml-1">({gstr1Due.toLocaleDateString("en-IN", { day: "numeric", month: "short" })})</span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${daysTo3B <= 3 ? "bg-[#ef4444]" : daysTo3B <= 7 ? "bg-[#f59e0b]" : "bg-[#22c55e]"}`} />
              <span className="text-[12px] text-[#4a5568]">GSTR-3B (Monthly return)</span>
            </div>
            <div className="text-right">
              <span className={`text-[12px] font-semibold ${daysTo3B <= 3 ? "text-[#ef4444]" : "text-[#1a1a2e]"}`}>{daysTo3B} days</span>
              <span className="text-[10px] text-[#94a3b8] ml-1">({gstr3bDue.toLocaleDateString("en-IN", { day: "numeric", month: "short" })})</span>
            </div>
          </div>
          {daysTo3B <= 5 && summary.totalGST > 0 && (
            <div className="bg-[#fde8e8]/50 rounded-[8px] p-2 mt-1">
              <p className="text-[11px] text-[#ef4444] font-medium">⚠️ Late fee: ₹50/day (CGST+SGST) + 18% interest on {fmt(summary.totalGST)} tax liability</p>
            </div>
          )}
        </div>
      </div>

      {/* ITC Expiry Alert */}
      {daysToExpiry <= 90 && daysToExpiry > 0 && summary.itcClaimable > 0 && (
        <div className="bg-[#fef9c3]/50 border border-[#f59e0b]/20 rounded-[12px] p-3">
          <p className="text-[12px] font-semibold text-[#a16207]">⏰ ITC Expiry: {daysToExpiry} days left</p>
          <p className="text-[11px] text-[#a16207] mt-0.5">
            Unclaimed ITC from FY {fy}-{(fy + 1).toString().slice(2)} expires on 30 Nov {fy + 1}. File before deadline or lose it forever.
          </p>
        </div>
      )}

      {/* Tax Intelligence */}
      {insights && (insights.summary.totalAtRisk > 0 || insights.summary.totalLost > 0 || (insights.scheme && insights.scheme.annualSavings > 0)) && (
        <div className="bg-gradient-to-br from-[#3b5bdb]/5 to-[#4c6ef5]/5 border border-[#3b5bdb]/20 rounded-[12px] p-4 space-y-3">
          <h2 className="text-[13px] font-semibold text-[#3b5bdb]">💡 Tax Intelligence</h2>
          <div className="grid grid-cols-3 gap-2">
            {insights.summary.totalAtRisk > 0 && (
              <div className="bg-[#fcfcfc] rounded-[8px] p-2 text-center">
                <p className="text-[9px] text-[#ef4444] font-medium uppercase">At Risk</p>
                <p className="text-[14px] font-bold text-[#ef4444] tabular-nums">{fmt(insights.summary.totalAtRisk)}</p>
              </div>
            )}
            {insights.summary.totalLost > 0 && (
              <div className="bg-[#fcfcfc] rounded-[8px] p-2 text-center">
                <p className="text-[9px] text-[#94a3b8] font-medium uppercase">Lost</p>
                <p className="text-[14px] font-bold text-[#94a3b8] tabular-nums">{fmt(insights.summary.totalLost)}</p>
              </div>
            )}
            {insights.scheme && insights.scheme.annualSavings > 0 && (
              <div className="bg-[#fcfcfc] rounded-[8px] p-2 text-center">
                <p className="text-[9px] text-[#22c55e] font-medium uppercase">Scheme Tip</p>
                <p className="text-[14px] font-bold text-[#22c55e] tabular-nums">{fmt(insights.scheme.annualSavings)}/yr</p>
              </div>
            )}
          </div>
          {insights.summary.topInsights.slice(0, 3).map((tip, i) => (
            <div key={i} className="flex items-start gap-2 text-[11px]">
              <span className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${tip.severity === "high" ? "bg-[#ef4444]" : tip.severity === "medium" ? "bg-[#f59e0b]" : "bg-[#3b5bdb]"}`} />
              <span className="text-[#4a5568]">{tip.title}</span>
            </div>
          ))}
        </div>
      )}

      {/* Recent Bills */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[13px] font-semibold text-[#1a1a2e]">Recent Bills</h2>
          <Link href="/bills" className="text-[11px] font-medium text-[#3b5bdb]">View all →</Link>
        </div>
        {bills.length === 0 ? (
          <div className="bg-[#eef2fb] rounded-[12px] p-6 text-center">
            <p className="text-[13px] text-[#4a5568]">No bills yet.</p>
            <Link href="/scan" className="mt-2 inline-block text-[12px] font-medium text-[#3b5bdb]">Scan your first bill →</Link>
          </div>
        ) : (
          <div className="space-y-1.5">
            {bills.map((bill) => (
              <div key={bill.id} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-2.5 flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium text-[#1a1a2e] truncate">{bill.sellerName || "Unknown"}</p>
                  <p className="text-[10px] text-[#94a3b8]">{bill.invoiceDate ? new Date(bill.invoiceDate).toLocaleDateString("en-IN") : "—"}</p>
                </div>
                <div className="flex items-center gap-2">
                  {bill.itcEligible && <span className="text-[9px] font-medium text-[#22c55e] bg-[#22c55e]/10 px-1.5 py-0.5 rounded">ITC</span>}
                  {!bill.sellerGstin && <span className="text-[9px] font-medium text-[#ef4444] bg-[#ef4444]/10 px-1.5 py-0.5 rounded">No GSTIN</span>}
                  <p className="text-[12px] font-semibold text-[#1a1a2e] tabular-nums">{bill.grandTotal ? fmt(Number(bill.grandTotal)) : "—"}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
