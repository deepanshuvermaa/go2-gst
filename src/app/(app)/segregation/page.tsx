"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PageIntro } from "@/components/page-intro";

interface StateRow {
  state: string;
  count: number;
  totalAmount: number;
  totalTax: number;
  itcEligible: number;
  cgst: number;
  sgst: number;
  igst: number;
}

interface SupplyTypeRow {
  type: string;
  count: number;
  totalAmount: number;
  totalTax: number;
  itcEligible: number;
}

interface ProductTypeSummary {
  count: number;
  totalTaxable: number;
  totalTax: number;
  transactions: number;
}

interface CrossTabRow {
  state: string;
  productType: string;
  count: number;
  totalAmount: number;
  totalTax: number;
}

interface SegregationData {
  byState: StateRow[];
  bySupplyType: SupplyTypeRow[];
  byProductType: {
    GOODS: ProductTypeSummary;
    SERVICES: ProductTypeSummary;
    MIXED: ProductTypeSummary;
  };
  stateServiceCrossTab: CrossTabRow[];
  total: number;
}

type Tab = "state" | "supply" | "product" | "cross";

const supplyLabel: Record<string, string> = {
  INTRA_STATE: "Intra-State",
  INTER_STATE: "Inter-State",
  EXPORT: "Export",
  SEZ_WITH_PAYMENT: "SEZ (w/ Payment)",
  SEZ_WITHOUT_PAYMENT: "SEZ (w/o Payment)",
  UNKNOWN: "Unknown",
};

export default function SegregationPage() {
  const [data, setData] = useState<SegregationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("state");

  useEffect(() => {
    fetch("/api/segregation")
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

  const tabs: { key: Tab; label: string }[] = [
    { key: "state", label: "By state" },
    { key: "supply", label: "Same state or other state" },
    { key: "product", label: "Goods or services" },
    { key: "cross", label: "State and type" },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageIntro
        id="segregation"
        title="Where you buy from"
        summary="Your purchases split by state, and by goods or services. Buying inside your own state means CGST and SGST; buying from another state means IGST. Your GST return needs this split, and Go2GST fills it in for you."
        question="What is the difference between CGST, SGST and IGST?"
      />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-[60px] rounded-[10px] bg-[#fff6df] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data || data.total === 0) {
    return (
      <div className="space-y-5">
        <PageIntro
        id="segregation"
        title="Where you buy from"
        summary="Your purchases split by state, and by goods or services. Buying inside your own state means CGST and SGST; buying from another state means IGST. Your GST return needs this split, and Go2GST fills it in for you."
        question="What is the difference between CGST, SGST and IGST?"
      />
        <div className="bg-[#fff6df] rounded-[12px] p-8 text-center">
          <p className="text-[14px] text-[#5f635e]">Add a few bills to see where your money goes.</p>
          <Link href="/scan" className="mt-3 inline-block text-[13px] font-medium text-[#8a5a00]">
            Scan bills to see segregation →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageIntro
        id="segregation"
        title="Where you buy from"
        summary="Your purchases split by state, and by goods or services. Buying inside your own state means CGST and SGST; buying from another state means IGST. Your GST return needs this split, and Go2GST fills it in for you."
        question="What is the difference between CGST, SGST and IGST?"
      />
      <p className="-mt-4 text-[13px] text-[#7c817b]">Based on {data.total} bills.</p>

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
          </button>
        ))}
      </div>

      {/* By State */}
      {tab === "state" && (
        <div className="space-y-2">
          {data.byState.length === 0 ? (
            <p className="text-[13px] text-[#7c817b] text-center py-6">No state found on your bills yet.</p>
          ) : (
            data.byState.map((row) => {
              const itcPct = pct(row.itcEligible, row.totalTax);
              return (
                <div key={row.state} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <p className="text-[13px] font-medium text-[#121212]">{row.state}</p>
                      <p className="text-[11px] text-[#7c817b]">{row.count} bill{row.count !== 1 ? "s" : ""}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[13px] font-semibold text-[#121212]">{fmt(row.totalAmount)}</p>
                      <p className="text-[11px] text-[#7c817b]">GST {fmt(row.totalTax)}</p>
                    </div>
                  </div>
                  {/* Tax breakdown */}
                  <div className="flex gap-3 text-[11px] mb-2">
                    {row.cgst > 0 && <span className="text-[#5f635e]">CGST {fmt(row.cgst)}</span>}
                    {row.sgst > 0 && <span className="text-[#5f635e]">SGST {fmt(row.sgst)}</span>}
                    {row.igst > 0 && <span className="text-[#5f635e]">IGST {fmt(row.igst)}</span>}
                  </div>
                  {/* ITC bar */}
                  {row.totalTax > 0 && (
                    <div>
                      <div className="flex justify-between text-[10px] text-[#7c817b] mb-0.5">
                        <span>GST you can claim back</span>
                        <span>{itcPct}% — {fmt(row.itcEligible)}</span>
                      </div>
                      <div className="h-1.5 bg-[#e4e6e3] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1e7f4f] rounded-full"
                          style={{ width: `${itcPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <Link
                    href={`/bills?state=${encodeURIComponent(row.state)}`}
                    className="mt-2 inline-block text-[11px] text-[#8a5a00] hover:underline"
                  >
                    View bills →
                  </Link>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* By Supply Type */}
      {tab === "supply" && (
        <div className="space-y-2">
          {data.bySupplyType.map((row) => {
            const itcPct = pct(row.itcEligible, row.totalTax);
            return (
              <div key={row.type} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[13px] font-medium text-[#121212]">
                      {supplyLabel[row.type] || row.type}
                    </p>
                    <p className="text-[11px] text-[#7c817b]">{row.count} bill{row.count !== 1 ? "s" : ""}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-semibold text-[#121212]">{fmt(row.totalAmount)}</p>
                    <p className="text-[11px] text-[#7c817b]">GST {fmt(row.totalTax)}</p>
                  </div>
                </div>
                {row.totalTax > 0 && (
                  <div className="mt-2">
                    <div className="flex justify-between text-[10px] text-[#7c817b] mb-0.5">
                      <span>GST you can claim back</span>
                      <span>{itcPct}%</span>
                    </div>
                    <div className="h-1.5 bg-[#e4e6e3] rounded-full overflow-hidden">
                      <div className="h-full bg-[#F6B02A] rounded-full" style={{ width: `${itcPct}%` }} />
                    </div>
                  </div>
                )}
                <Link
                  href={`/bills?supplyType=${encodeURIComponent(row.type)}`}
                  className="mt-2 inline-block text-[11px] text-[#8a5a00] hover:underline"
                >
                  View bills →
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* Goods vs Services */}
      {tab === "product" && (
        <div className="space-y-3">
          {(["GOODS", "SERVICES", "MIXED"] as const).map((pt) => {
            const row = data.byProductType[pt];
            if (row.transactions === 0) return null;
            const color = pt === "GOODS" ? "#16a34a" : pt === "SERVICES" ? "#7c3aed" : "#d97706";
            const bgColor = pt === "GOODS" ? "#dcfce7" : pt === "SERVICES" ? "#ede9fe" : "#fef3c7";
            return (
              <div key={pt} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
                <div className="flex items-start justify-between">
                  <div>
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded"
                      style={{ color, backgroundColor: bgColor }}
                    >
                      {pt}
                    </span>
                    <p className="text-[12px] text-[#7c817b] mt-1">
                      {row.transactions} transaction{row.transactions !== 1 ? "s" : ""}
                      {row.count > 0 ? `, ${row.count} line item${row.count !== 1 ? "s" : ""}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-semibold text-[#121212]">{fmt(row.totalTaxable)}</p>
                    <p className="text-[11px] text-[#7c817b]">GST {fmt(row.totalTax)}</p>
                  </div>
                </div>
                <Link
                  href={pt !== "MIXED" ? `/bills?productType=${pt}` : "/bills"}
                  className="mt-2 inline-block text-[11px] text-[#8a5a00] hover:underline"
                >
                  View bills →
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* State × Service cross-tab */}
      {tab === "cross" && (
        <div className="space-y-2">
          {data.stateServiceCrossTab.length === 0 ? (
            <p className="text-[13px] text-[#7c817b] text-center py-6">Not enough bills yet.</p>
          ) : (
            <>
              <p className="text-[11px] text-[#7c817b]">State-wise split between goods and services purchases.</p>
              {data.stateServiceCrossTab.map((row, i) => {
                const ptColor =
                  row.productType === "SERVICES"
                    ? "text-[#7c3aed] bg-[#ede9fe]"
                    : row.productType === "MIXED"
                    ? "text-[#d97706] bg-[#fef3c7]"
                    : "text-[#16a34a] bg-[#dcfce7]";
                return (
                  <div key={i} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-[13px] font-medium text-[#121212]">{row.state}</p>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${ptColor}`}>
                          {row.productType}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7c817b] mt-0.5">{row.count} bill{row.count !== 1 ? "s" : ""}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[12px] font-semibold text-[#121212]">{fmt(row.totalAmount)}</p>
                      <p className="text-[10px] text-[#7c817b]">GST {fmt(row.totalTax)}</p>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
