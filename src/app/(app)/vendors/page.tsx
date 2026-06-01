"use client";

import { useState, useEffect } from "react";
import { Badge } from "@/components/ui";

interface Vendor {
  id: string;
  name: string;
  gstin: string;
  tradeName: string | null;
  state: string | null;
  totalSpend: string | null;
  transactionCount: number;
  status: string | null;
  isRecurring: boolean;
  categories: string[];
}

export default function VendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/vendors")
      .then((r) => r.json())
      .then((d) => setVendors(d.vendors || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Vendors</h1>
        <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-[60px] rounded-[10px] bg-[#eef2fb] animate-pulse" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Vendors</h1>

      {vendors.length === 0 ? (
        <div className="bg-[#eef2fb] rounded-[12px] p-8 text-center">
          <p className="text-[14px] text-[#4a5568]">No vendors yet. Vendors are auto-created when you scan bills.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {vendors.map((v) => (
            <div key={v.id} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-[13px] font-medium text-[#1a1a2e]">{v.name}</p>
                  {v.isRecurring && <Badge variant="info">Recurring</Badge>}
                  {v.status === "Cancelled" && <Badge variant="danger">Cancelled</Badge>}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[11px] text-[#94a3b8] font-mono">{v.gstin}</span>
                  {v.state && <span className="text-[11px] text-[#94a3b8]">• {v.state}</span>}
                </div>
              </div>
              <div className="text-right">
                <p className="text-[13px] font-semibold text-[#1a1a2e] tabular-nums">{v.totalSpend ? fmt(Number(v.totalSpend)) : "—"}</p>
                <p className="text-[11px] text-[#94a3b8]">{v.transactionCount} bills</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
